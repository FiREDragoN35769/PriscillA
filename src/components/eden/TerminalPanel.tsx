import { useEffect, useRef, useState } from "react";
import { Terminal as TerminalIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function TerminalPanel() {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<unknown>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const fitAddonRef = useRef<unknown>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let term: InstanceType<typeof import("@xterm/xterm").Terminal> | null = null;
    let fitAddon: InstanceType<typeof import("@xterm/addon-fit").FitAddon> | null = null;
    let ws: WebSocket | null = null;

    const initTerminal = async () => {
      const { Terminal } = await import("@xterm/xterm");
      const { FitAddon } = await import("@xterm/addon-fit");

      await import("@xterm/xterm/css/xterm.css");

      if (!terminalRef.current) return;

      term = new Terminal({
        cursorBlink: true,
        fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', 'Cascadia Code', Menlo, Monaco, monospace",
        theme: {
          background: "#0d1117",
          foreground: "#c9d1d9",
          cursor: "#58a6ff",
          selectionBackground: "#264f78",
          black: "#484f58",
          red: "#ff7b72",
          green: "#3fb950",
          yellow: "#d29922",
          blue: "#58a6ff",
          magenta: "#bc8cff",
          cyan: "#39c5cf",
          white: "#b1bac4",
          brightBlack: "#6e7681",
          brightRed: "#ffa198",
          brightGreen: "#56d364",
          brightYellow: "#e3b341",
          brightBlue: "#79c0ff",
          brightMagenta: "#d2a8ff",
          brightCyan: "#56d4dd",
          brightWhite: "#f0f6fc",
        },
        allowProposedApi: true,
      });

      fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(terminalRef.current);
      fitAddon.fit();

      xtermRef.current = term;
      fitAddonRef.current = fitAddon;

      term.writeln("\x1b[1;36m  ╔══════════════════════════════════════╗\x1b[0m");
      term.writeln("\x1b[1;36m  ║     EDEN Terminal — Connected        ║\x1b[0m");
      term.writeln("\x1b[1;36m  ╚══════════════════════════════════════╝\x1b[0m");
      term.writeln("");

      // Connect WebSocket
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws/terminal`;
      
      try {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.binaryType = "arraybuffer";

        ws.onopen = () => {
          setConnected(true);
          
        };

        ws.onmessage = (event) => {
          if (event.data instanceof ArrayBuffer) {
            const data = new Uint8Array(event.data);
            const text = new TextDecoder().decode(data);
            term?.write(text);
          } else {
            term?.write(event.data);
          }
        };

        ws.onclose = () => {
          setConnected(false);
          term?.writeln("\r\n\x1b[33m  [Disconnected — click Reconnect]\x1b[0m");
        };

        ws.onerror = () => {
          
          setConnected(false);
          term?.writeln("\r\n\x1b[31m  [Connection error]\x1b[0m");
        };

        // Send keystrokes to PTY
        term.onData((data: string) => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            const encoder = new TextEncoder();
            ws.send(encoder.encode(data));
          }
        });

        // Handle resize
        const onResize = () => {
          fitAddon?.fit();
          if (ws && ws.readyState === WebSocket.OPEN && term) {
            const cols = term.cols;
            const rows = term.rows;
            // Resize message: opcode '1' + 4 bytes cols + 4 bytes rows
            const buf = new ArrayBuffer(9);
            const view = new DataView(buf);
            view.setUint8(0, 0x01);
            view.setUint32(1, cols, false);
            view.setUint32(5, rows, false);
            ws.send(buf);
          }
        };

        term.onResize(onResize);
        window.addEventListener("resize", onResize);

        // Initial resize
        setTimeout(onResize, 100);
      } catch (e) {
        
        term?.writeln(`\x1b[31m  [Error: ${e}]\x1b[0m`);
      }
    };

    initTerminal();

    return () => {
      ws?.close();
      term?.dispose();
    };
  }, []);

  const reconnect = () => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    // Force remount by toggling a key — simplest approach
    
    window.location.reload();
  };

  return (
    <div className="flex flex-col h-full">
      <div className="border-b border-border px-4 py-2 flex items-center gap-2 flex-shrink-0">
        <TerminalIcon className="h-4 w-4 text-primary" />
        <h2 className="font-semibold text-sm text-foreground">Terminal</h2>
        <Badge variant={connected ? "default" : "secondary"} className="ml-2 text-[10px]">
          {connected ? "Connected" : "Offline"}
        </Badge>
        <div className="ml-auto flex gap-1">
          {!connected && (
            <Button variant="outline" size="sm" className="h-6 text-[10px]" onClick={reconnect}>
              Reconnect
            </Button>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-hidden bg-[#0d1117] p-1">
        <div ref={terminalRef} className="h-full w-full" />
      </div>
    </div>
  );
}
