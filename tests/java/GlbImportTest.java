import com.firedragon.priscilla.GlbImport;
import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;

/** Standalone tests: java com.sun.tools.javac.Main ... ; java GlbImportTest */
public class GlbImportTest {
    private static int passed;
    private static void check(boolean value) { if (!value) throw new AssertionError(); }
    private interface Operation { void run() throws Exception; }
    private static void fails(Operation operation) throws Exception {
        try { operation.run(); } catch (IOException expected) { return; }
        throw new AssertionError("Expected a failed import");
    }
    private static byte[] header(long length) {
        return ByteBuffer.allocate(20).order(ByteOrder.LITTLE_ENDIAN)
            .putInt(0x46546c67).putInt(2).putInt((int) length).putInt(4).putInt(0x4e4f534a).array();
    }
    private static byte[] model() {
        byte[] bytes = Arrays.copyOf(header(24), 24);
        bytes[20] = '{'; bytes[21] = '}'; bytes[22] = ' '; bytes[23] = ' ';
        return bytes;
    }
    public static void main(String[] args) throws Exception {
        Path directory = Files.createTempDirectory("eden-import-test-");
        try {
            byte[] original = model();
            File file = GlbImport.toTemporaryFile(new ByteArrayInputStream(original), directory.toFile());
            check(Arrays.equals(original, Files.readAllBytes(file.toPath())));
            check(GlbImport.temporaryFile(directory.toFile(), file.getName()).equals(file.getCanonicalFile()));
            Files.delete(file.toPath()); passed++;

            File padded = GlbImport.toTemporaryFile(new ByteArrayInputStream(Arrays.copyOf(original, original.length + 3)), directory.toFile());
            check(Arrays.equals(original, Files.readAllBytes(padded.toPath())));
            Files.delete(padded.toPath()); passed++;

            for (byte[] broken : new byte[][] { new byte[0], Arrays.copyOf(original, 23) }) {
                fails(() -> GlbImport.toTemporaryFile(new ByteArrayInputStream(broken), directory.toFile()));
                check(directory.toFile().list().length == 0);
            }
            passed++;
            for (int field : new int[] { 0, 4, 12, 16 }) {
                byte[] broken = original.clone(); ByteBuffer.wrap(broken).order(ByteOrder.LITTLE_ENDIAN).putInt(field, 0);
                fails(() -> GlbImport.toTemporaryFile(new ByteArrayInputStream(broken), directory.toFile()));
                check(directory.toFile().list().length == 0);
            }
            passed++;

            fails(() -> GlbImport.toTemporaryFile(new InputStream() {
                public int read() throws IOException { throw new IOException("Provider lost permission"); }
            }, directory.toFile()));
            check(directory.toFile().list().length == 0);
            fails(() -> GlbImport.copy(new ByteArrayInputStream(original), new OutputStream() {
                public void write(int value) throws IOException { throw new IOException("Storage full"); }
            }));
            passed++;

            for (String token : new String[] { "../eden-import-123.glb", "/sdcard/model.glb", "source.glb", "" }) {
                fails(() -> GlbImport.temporaryFile(directory.toFile(), token));
            }
            passed++;

            Thread.currentThread().interrupt();
            try { fails(() -> GlbImport.toTemporaryFile(new ByteArrayInputStream(original), directory.toFile())); }
            finally { Thread.interrupted(); }
            check(directory.toFile().list().length == 0); passed++;

            long length = 300L * 1024 * 1024;
            InputStream zeros = new InputStream() {
                long left = length - 20;
                public int read() { if (left == 0) return -1; left--; return 0; }
                public int read(byte[] out, int offset, int count) {
                    if (left == 0) return -1;
                    count = (int) Math.min(left, count); Arrays.fill(out, offset, offset + count, (byte) 0); left -= count; return count;
                }
            };
            final long[] written = { 0 };
            GlbImport.copy(new SequenceInputStream(new ByteArrayInputStream(header(length)), zeros), new OutputStream() {
                public void write(int value) { written[0]++; }
                public void write(byte[] bytes, int offset, int count) { check(count <= 65536); written[0] += count; }
            });
            check(written[0] == length); passed++;
            System.out.println("PASS: " + passed + " GLB copy, failure, cancellation, cleanup, path and 300 MB streaming checks.");
        } finally {
            for (File file : Objects.requireNonNull(directory.toFile().listFiles())) file.delete();
            Files.delete(directory);
        }
    }
}
