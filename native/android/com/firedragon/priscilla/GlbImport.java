package com.firedragon.priscilla;

import java.io.DataInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Validate and copy the chosen document without a full-file/base64 allocation. */
public final class GlbImport {
    private GlbImport() {}

    public static File toTemporaryFile(InputStream input, File directory) throws IOException {
        File temporary = File.createTempFile("eden-import-", ".glb", directory);
        try {
            try (OutputStream output = new FileOutputStream(temporary)) { copy(input, output); }
            return temporary;
        } catch (IOException | RuntimeException error) {
            temporary.delete();
            throw error;
        }
    }

    public static File temporaryFile(File directory, String token) throws IOException {
        if (!token.matches("eden-import-[A-Za-z0-9_-]+\\.glb")) throw new IOException("Invalid temporary model.");
        File parent = directory.getCanonicalFile();
        File file = new File(parent, token).getCanonicalFile();
        if (!parent.equals(file.getParentFile())) throw new IOException("Invalid temporary model.");
        return file;
    }

    public static void copy(InputStream input, OutputStream output) throws IOException {
        byte[] header = new byte[20];
        new DataInputStream(input).readFully(header);
        ByteBuffer words = ByteBuffer.wrap(header).order(ByteOrder.LITTLE_ENDIAN);
        long length = words.getInt(8) & 0xffffffffL;
        long jsonLength = words.getInt(12) & 0xffffffffL;
        if (words.getInt(0) != 0x46546c67 || words.getInt(4) != 2 ||
            words.getInt(16) != 0x4e4f534a || length < 24 || jsonLength < 4 ||
            jsonLength % 4 != 0 || jsonLength > length - 20) {
            throw new IOException("Choose a complete GLB 2.0 model.");
        }
        output.write(header);
        byte[] buffer = new byte[65536];
        long remaining = length - header.length;
        while (remaining > 0) {
            if (Thread.currentThread().isInterrupted()) throw new InterruptedIOException("Import stopped.");
            int count = input.read(buffer, 0, (int) Math.min(buffer.length, remaining));
            if (count < 0) throw new IOException("The selected GLB is incomplete.");
            if (count == 0) throw new IOException("Could not read the selected GLB.");
            output.write(buffer, 0, count);
            remaining -= count;
        }
        // Some exporters add trailing bytes after the declared GLB length.
        // The declared model was copied completely, so ignore the extra bytes.
    }
}
