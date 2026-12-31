#include <jni.h>
#include <algorithm>
#include <atomic>
#include <cstdint>
#include <string>
#include <vector>
#include <mutex>
#include "llama.h"
#include "mtmd.h"
#include "mtmd-helper.h"
#include "sin_chat_prompt.h"

static std::mutex g_mutex;
// Keeps the model and projector alive while vision prepares outside the chat lock.
static std::mutex g_vision_lifetime_mutex;
static std::atomic_bool g_cancel{false};
static std::atomic_bool g_chat_waiting{false};
static std::atomic_bool g_vision_running{false};
static std::atomic_uint64_t g_chat_epoch{0};
static std::atomic_int g_generation_stage{0};
static std::atomic_int g_generation_progress{0};
static std::atomic_int g_model_load_progress{0};

static bool model_load_progress_callback(float progress, void *) {
    int percent = (int)(progress * 100.0f + 0.5f);
    if (percent < 0) percent = 0;
    if (percent > 100) percent = 100;
    g_model_load_progress.store(percent);
    return true;
}
static llama_model * g_model = nullptr;
static llama_context * g_ctx = nullptr;
static mtmd_context * g_mtmd = nullptr;
static constexpr int SIN_CONTEXT = 2048;
// Report completed prompt work sooner and limit CPU decode memory on phones.
static constexpr int SIN_BATCH = 64;
static constexpr int SIN_MAX_OUTPUT = 96;
static constexpr int SIN_MAX_PROMPT = SIN_CONTEXT - SIN_MAX_OUTPUT;

static bool should_abort_decode(void *) {
    return g_cancel.load() || (g_vision_running.load() && g_chat_waiting.load());
}

struct VisionDecodeScope {
    VisionDecodeScope() { g_vision_running.store(true); }
    ~VisionDecodeScope() { g_vision_running.store(false); }
};

struct GenerationProgressScope {
    GenerationProgressScope() { g_generation_progress.store(0); g_generation_stage.store(1); }
    ~GenerationProgressScope() { g_generation_stage.store(0); }
};

static jstring new_utf8_string(JNIEnv * env, const std::string & value) {
    jclass string_class = env->FindClass("java/lang/String");
    jmethodID constructor = env->GetMethodID(string_class, "<init>", "([BLjava/lang/String;)V");
    jbyteArray bytes = env->NewByteArray((jsize) value.size());
    if (!value.empty()) env->SetByteArrayRegion(bytes, 0, (jsize) value.size(), reinterpret_cast<const jbyte *>(value.data()));
    jstring charset = env->NewStringUTF("UTF-8");
    jstring result = (jstring) env->NewObject(string_class, constructor, bytes, charset);
    env->DeleteLocalRef(charset);
    env->DeleteLocalRef(bytes);
    env->DeleteLocalRef(string_class);
    return result;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeLoadModel(JNIEnv* env, jobject, jstring path) {
    if (!path) return JNI_FALSE;
    const char * p = env->GetStringUTFChars(path, nullptr);
    if (!p) return JNI_FALSE;
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_model && g_ctx) { env->ReleaseStringUTFChars(path, p); return JNI_TRUE; }
    llama_backend_init();
    llama_model_params mp = llama_model_default_params();
    mp.n_gpu_layers = 0;
    g_model_load_progress.store(0);
    mp.progress_callback = model_load_progress_callback;
    mp.progress_callback_user_data = nullptr;
    g_model = llama_model_load_from_file(p, mp);
    env->ReleaseStringUTFChars(path, p);
    if (!g_model) return JNI_FALSE;
    g_model_load_progress.store(100);
    llama_context_params cp = llama_context_default_params();
    cp.n_ctx = SIN_CONTEXT;
    cp.n_batch = SIN_BATCH;
    cp.n_ubatch = SIN_BATCH;
    cp.n_threads = 4;
    cp.n_threads_batch = 4;
    cp.abort_callback = should_abort_decode;
    g_ctx = llama_init_from_model(g_model, cp);
    if (!g_ctx) { llama_model_free(g_model); g_model = nullptr; return JNI_FALSE; }
    return JNI_TRUE;
}

static bool evaluate_prompt(const std::vector<llama_token> & tokens) {
    for (size_t offset = 0; offset < tokens.size(); offset += SIN_BATCH) {
        if (g_cancel.load()) return false;
        int count = (int) std::min<size_t>(SIN_BATCH, tokens.size() - offset);
        llama_batch batch = llama_batch_get_one(const_cast<llama_token *>(tokens.data() + offset), count);
        if (llama_decode(g_ctx, batch) != 0) return false;
        g_generation_progress.fetch_add(count);
    }
    return true;
}

extern "C" JNIEXPORT void JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeCancelGeneration(JNIEnv*, jobject) { g_cancel.store(true); }

extern "C" JNIEXPORT jint JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeModelLoadProgress(JNIEnv*, jobject) { return g_model_load_progress.load(); }

extern "C" JNIEXPORT jstring JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeGenerationStatus(JNIEnv* env, jobject) {
    const char * stages[] = {"idle", "waiting", "formatting", "evaluating", "generating"};
    const int stage = g_generation_stage.load();
    const char * label = stage >= 0 && stage <= 4 ? stages[stage] : "unknown";
    return new_utf8_string(env, std::string(label) + "|" + std::to_string(g_generation_progress.load()));
}

static std::string generate_locked(const std::string & text) {
    if (!g_model || !g_ctx) return "Eden's local model is not ready yet.";
    const llama_vocab * vocab = llama_model_get_vocab(g_model);
    int n = -llama_tokenize(vocab, text.c_str(), (int)text.size(), nullptr, 0, true, true);
    if (n <= 0) return "Eden could not tokenize the prompt.";
    std::vector<llama_token> tokens(n);
    if (llama_tokenize(vocab, text.c_str(), (int)text.size(), tokens.data(), n, true, true) < 0) return "Eden could not tokenize the prompt.";

    if ((int)tokens.size() > SIN_MAX_PROMPT) {
        // The web layer normally keeps native history below this limit. Preserve the
        // template prefix and newest user turn if an unusually long attachment slips through.
        const int keepHead = 256;
        const int keepTail = SIN_MAX_PROMPT - keepHead;
        std::vector<llama_token> trimmed;
        trimmed.reserve(SIN_MAX_PROMPT);
        trimmed.insert(trimmed.end(), tokens.begin(), tokens.begin() + keepHead);
        trimmed.insert(trimmed.end(), tokens.end() - keepTail, tokens.end());
        tokens.swap(trimmed);
    }

    g_generation_progress.store(0);
    g_generation_stage.store(3);
    llama_memory_clear(llama_get_memory(g_ctx), true);
    if (!evaluate_prompt(tokens)) return g_cancel.load() ? "" : "Eden could not evaluate the prompt.";

    llama_sampler * sampler = llama_sampler_chain_init(llama_sampler_chain_default_params());
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(0.65f));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.8f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));

    g_generation_progress.store(0);
    g_generation_stage.store(4);
    std::string out;
    out.reserve(2048);
    for (int i = 0; i < SIN_MAX_OUTPUT && !g_cancel.load(); ++i) {
        llama_token id = llama_sampler_sample(sampler, g_ctx, -1);
        if (llama_vocab_is_eog(vocab, id)) break;
        char buf[1024];
        int len = llama_token_to_piece(vocab, id, buf, sizeof(buf), 0, true);
        if (len > 0) out.append(buf, len);
        llama_sampler_accept(sampler, id);
        llama_batch next = llama_batch_get_one(&id, 1);
        if (llama_decode(g_ctx, next) != 0) break;
        g_generation_progress.fetch_add(1);
    }
    llama_sampler_free(sampler);
    if (out.empty() && !g_cancel.load()) out = "Eden's local model returned no text.";
    return out;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeGenerate(JNIEnv* env, jobject, jstring prompt) {
    if (!prompt) return new_utf8_string(env, "Eden received an empty prompt.");
    const char * input = env->GetStringUTFChars(prompt, nullptr);
    if (!input) return new_utf8_string(env, "Eden could not read the prompt.");
    std::string text(input);
    env->ReleaseStringUTFChars(prompt, input);
    g_chat_waiting.store(true);
    g_chat_epoch.fetch_add(1);
    GenerationProgressScope progress_scope;
    std::lock_guard<std::mutex> lock(g_mutex);
    // A prior timed-out request may still be unwinding. Do not revive it while
    // this request waits for the model lock.
    g_cancel.store(false);
    g_chat_waiting.store(false);
    g_generation_stage.store(2);
    return new_utf8_string(env, generate_locked(text));
}

static std::string format_chat_prompt(const std::vector<llama_chat_message> & chat) {
    const char * chat_template = llama_model_chat_template(g_model, nullptr);
    if (!chat_template || !*chat_template) return {};
    std::vector<char> formatted(2048);
    int32_t length = llama_chat_apply_template(chat_template, chat.data(), chat.size(), true, formatted.data(), (int32_t) formatted.size());
    if (length <= 0) return {};
    if ((size_t) length > formatted.size()) {
        formatted.resize((size_t) length + 1);
        length = llama_chat_apply_template(chat_template, chat.data(), chat.size(), true, formatted.data(), (int32_t) formatted.size());
        if (length <= 0 || (size_t) length > formatted.size()) return {};
    }
    return sin_final_answer_prompt(std::string(formatted.data(), (size_t) length));
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeGenerateChat(
        JNIEnv* env, jobject, jobjectArray roleArray, jobjectArray contentArray) {
    if (!roleArray || !contentArray) return new_utf8_string(env, "Eden received an empty chat.");
    const jsize count = std::min(env->GetArrayLength(roleArray), env->GetArrayLength(contentArray));
    if (count <= 0) return new_utf8_string(env, "Eden received an empty chat.");

    std::vector<std::string> roles;
    std::vector<std::string> contents;
    roles.reserve((size_t) count);
    contents.reserve((size_t) count);
    for (jsize i = 0; i < count; ++i) {
        jstring roleValue = (jstring) env->GetObjectArrayElement(roleArray, i);
        jstring contentValue = (jstring) env->GetObjectArrayElement(contentArray, i);
        const char * roleChars = roleValue ? env->GetStringUTFChars(roleValue, nullptr) : nullptr;
        const char * contentChars = contentValue ? env->GetStringUTFChars(contentValue, nullptr) : nullptr;
        roles.emplace_back(roleChars ? roleChars : "user");
        contents.emplace_back(contentChars ? contentChars : "");
        if (roleChars) env->ReleaseStringUTFChars(roleValue, roleChars);
        if (contentChars) env->ReleaseStringUTFChars(contentValue, contentChars);
        if (roleValue) env->DeleteLocalRef(roleValue);
        if (contentValue) env->DeleteLocalRef(contentValue);
    }

    g_chat_waiting.store(true);
    g_chat_epoch.fetch_add(1);
    GenerationProgressScope progress_scope;
    std::lock_guard<std::mutex> lock(g_mutex);
    g_cancel.store(false);
    g_chat_waiting.store(false);
    g_generation_stage.store(2);
    if (!g_model || !g_ctx) return new_utf8_string(env, "Eden's local model is not ready yet.");

    std::vector<llama_chat_message> chat;
    chat.reserve((size_t) count);
    for (jsize i = 0; i < count; ++i) chat.push_back({roles[(size_t) i].c_str(), contents[(size_t) i].c_str()});
    const std::string prompt = format_chat_prompt(chat);
    if (prompt.empty()) return new_utf8_string(env, "Eden could not apply the GGUF chat template.");
    const std::string output = generate_locked(prompt);
    return new_utf8_string(env, output);
}


extern "C" JNIEXPORT jboolean JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeLoadVision(JNIEnv* env, jobject, jstring modelPath, jstring projectorPath) {
    if (!modelPath || !projectorPath) return JNI_FALSE;
    const char * model_p = env->GetStringUTFChars(modelPath, nullptr);
    const char * projector_p = env->GetStringUTFChars(projectorPath, nullptr);
    if (!model_p || !projector_p) {
        if (model_p) env->ReleaseStringUTFChars(modelPath, model_p);
        if (projector_p) env->ReleaseStringUTFChars(projectorPath, projector_p);
        return JNI_FALSE;
    }
    const std::string projector_file(projector_p);
    env->ReleaseStringUTFChars(modelPath, model_p);
    env->ReleaseStringUTFChars(projectorPath, projector_p);
    std::lock_guard<std::mutex> vision_lifetime(g_vision_lifetime_mutex);
    llama_model * model;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        if (!g_model || !g_ctx || g_chat_waiting.load()) return JNI_FALSE;
        model = g_model;
    }
    // Qwen3.5 is itself multimodal. The model path must identify the same
    // already-loaded brain; only the matching mmproj is attached here.
    mtmd_context_params params = mtmd_context_params_default();
    params.use_gpu = false;
    params.n_threads = 2;
    params.print_timings = false;
    params.warmup = false;
    // Leave ample room for the question and answer in the phone's 2048-token context.
    params.image_min_tokens = 64;
    params.image_max_tokens = 576;
    uint64_t chat_epoch = g_chat_epoch.load();
    params.progress_callback = [](float, void * user_data) {
        return !g_chat_waiting.load() && g_chat_epoch.load() == *static_cast<const uint64_t *>(user_data);
    };
    params.progress_callback_user_data = &chat_epoch;
    mtmd_context * prepared = mtmd_init_from_file(projector_file.c_str(), model, params);
    if (!prepared) return JNI_FALSE;
    if (!mtmd_support_vision(prepared)) { mtmd_free(prepared); return JNI_FALSE; }
    mtmd_context * previous = nullptr;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        if (!g_chat_waiting.load() && g_chat_epoch.load() == chat_epoch && g_model == model) {
            previous = g_mtmd;
            g_mtmd = prepared;
            prepared = nullptr;
        }
    }
    if (previous) mtmd_free(previous);
    if (prepared) { mtmd_free(prepared); return JNI_FALSE; }
    return JNI_TRUE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeVisionAvailable(JNIEnv*, jobject) {
    std::lock_guard<std::mutex> lock(g_mutex);
    return g_mtmd && mtmd_support_vision(g_mtmd) ? JNI_TRUE : JNI_FALSE;
}


extern "C" JNIEXPORT jstring JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeDescribeImage(JNIEnv* env, jobject, jbyteArray imageBytes, jstring question) {
    if (!imageBytes) return env->NewStringUTF("Eden received no image.");
    std::lock_guard<std::mutex> vision_lifetime(g_vision_lifetime_mutex);
    mtmd_context * vision;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        if (!g_model || !g_ctx || !g_mtmd) return env->NewStringUTF("Eden vision is not ready.");
        if (g_chat_waiting.load()) return env->NewStringUTF("");
        vision = g_mtmd;
    }
    const uint64_t chat_epoch = g_chat_epoch.load();

    const jsize len = env->GetArrayLength(imageBytes);
    if (len <= 0) return env->NewStringUTF("Eden received an empty image.");
    std::vector<unsigned char> bytes((size_t) len);
    env->GetByteArrayRegion(imageBytes, 0, len, reinterpret_cast<jbyte *>(bytes.data()));

    auto opt = mtmd_helper_init_opt_default();
    auto wrapper = mtmd_helper_bitmap_init_from_buf(vision, bytes.data(), bytes.size(), false, opt);
    if (!wrapper.bitmap) return env->NewStringUTF("Eden could not decode that image.");
    if (g_chat_waiting.load()) {
        mtmd_bitmap_free(wrapper.bitmap);
        return env->NewStringUTF("");
    }

    std::string q = "Describe what you see clearly and concisely.";
    if (question) {
        const char * raw = env->GetStringUTFChars(question, nullptr);
        if (raw) { if (*raw) q.assign(raw); env->ReleaseStringUTFChars(question, raw); }
    }
    const std::string user_content = std::string(mtmd_default_marker()) + "\n" + q;
    const std::vector<llama_chat_message> chat = {
        {"system", "Describe only the supplied image. Use visible evidence; never guess hidden details. Answer briefly without reasoning or control tags."},
        {"user", user_content.c_str()}
    };
    std::string prompt;
    {
        std::lock_guard<std::mutex> lock(g_mutex);
        if (g_chat_waiting.load() || g_chat_epoch.load() != chat_epoch) { mtmd_bitmap_free(wrapper.bitmap); return env->NewStringUTF(""); }
        prompt = format_chat_prompt(chat);
    }
    if (prompt.empty()) { mtmd_bitmap_free(wrapper.bitmap); return env->NewStringUTF("Eden could not format the image request."); }
    mtmd_input_text input{prompt.c_str(), prompt.size(), true, true};
    const mtmd_bitmap * bitmaps[] = { wrapper.bitmap };
    mtmd_input_chunks * chunks = mtmd_input_chunks_init();
    int tok = mtmd_tokenize(vision, chunks, &input, bitmaps, 1);
    mtmd_bitmap_free(wrapper.bitmap);
    if (tok != 0) { mtmd_input_chunks_free(chunks); return env->NewStringUTF("Eden could not prepare the image for vision."); }
    if (g_chat_waiting.load() || g_chat_epoch.load() != chat_epoch) { mtmd_input_chunks_free(chunks); return env->NewStringUTF(""); }

    // Image decoding and preprocessing can take a long time on a phone. Chat can
    // use the native model until this short, shared-context evaluation begins.
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_chat_waiting.load() || g_chat_epoch.load() != chat_epoch) { mtmd_input_chunks_free(chunks); return env->NewStringUTF(""); }
    VisionDecodeScope vision_scope;
    g_cancel.store(false);
    llama_memory_clear(llama_get_memory(g_ctx), true);
    llama_pos n_past = 0;
    int eval = mtmd_helper_eval_chunks(vision, g_ctx, chunks, 0, 0, SIN_BATCH, true, &n_past);
    mtmd_input_chunks_free(chunks);
    if (eval != 0) return env->NewStringUTF(g_chat_waiting.load() ? "" : "Eden could not evaluate the image.");
    if (g_chat_waiting.load()) return env->NewStringUTF("");

    const llama_vocab * vocab = llama_model_get_vocab(g_model);
    llama_sampler * sampler = llama_sampler_chain_init(llama_sampler_chain_default_params());
    llama_sampler_chain_add(sampler, llama_sampler_init_temp(0.45f));
    llama_sampler_chain_add(sampler, llama_sampler_init_top_p(0.85f, 1));
    llama_sampler_chain_add(sampler, llama_sampler_init_dist(LLAMA_DEFAULT_SEED));
    std::string out;
    for (int i = 0; i < SIN_MAX_OUTPUT && !g_chat_waiting.load() && !g_cancel.load(); ++i) {
        llama_token id = llama_sampler_sample(sampler, g_ctx, -1);
        if (llama_vocab_is_eog(vocab, id)) break;
        char buf[1024];
        int n = llama_token_to_piece(vocab, id, buf, sizeof(buf), 0, true);
        if (n > 0) out.append(buf, n);
        llama_sampler_accept(sampler, id);
        llama_batch next = llama_batch_get_one(&id, 1);
        if (llama_decode(g_ctx, next) != 0) break;
    }
    llama_sampler_free(sampler);
    if (out.empty() && !g_chat_waiting.load()) out = "Eden vision returned no description.";
    return new_utf8_string(env, out);
}


extern "C" JNIEXPORT void JNICALL
Java_com_sin_ai_LocalInferenceBridge_nativeUnload(JNIEnv*, jobject) {
    std::lock_guard<std::mutex> vision_lifetime(g_vision_lifetime_mutex);
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_mtmd) { mtmd_free(g_mtmd); g_mtmd = nullptr; }
    if (g_ctx) { llama_free(g_ctx); g_ctx = nullptr; }
    if (g_model) { llama_model_free(g_model); g_model = nullptr; }
    llama_backend_free();
}
