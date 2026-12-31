#pragma once
#include <string>

// Qwen3.5 disables thinking with an empty, closed block in the assistant
// generation prefix. A /no_think instruction in the user text is ineffective.
inline std::string sin_final_answer_prompt(std::string prompt) {
    const std::string assistant = "<|im_start|>assistant\n";
    const size_t start = prompt.rfind(assistant);
    if (start == std::string::npos) return prompt;
    const size_t prefix = start + assistant.size();
    const std::string suffix = prompt.substr(prefix);
    if (suffix.find("</think>") != std::string::npos) return prompt;
    if (suffix.find_first_not_of(" \t\r\n") == std::string::npos || suffix == "<think>\n" || suffix == "<think>") {
        prompt.resize(prefix);
        prompt += "<think>\n\n</think>\n\n";
    }
    return prompt;
}
