// Starts the compiler's WebAssembly and carries bytes in and out of it. ../blood/serve.blood is the other side.
// core.ts and the build (../tools/library.ts) both run it through here.

/** What the module exports, as far as it's used here. */
export interface Compiler {
  memory: WebAssembly.Memory;
  __stack_pointer: WebAssembly.Global;
  blood_alloc(size: number, align: number): number;
  /** Prepares the standard library, once, at build time; 0 when it worked. */
  blood_web_pack(): number;
  /** Starts from the prepared library and answers what `blood_web_call` takes, or 0 when it was refused. */
  blood_web_open(): bigint;
  /** Answers one message. */
  blood_web_call(held: bigint): void;
}

/** What the compiler says: an answer (JSON), why it refused, or the packed library. */
export const SAID = { answer: 0, refused: 1, packed: 3 } as const;

export interface Host {
  /** The message for this call. */
  next(): Uint8Array;
  /** `bytes` is a view of the compiler's memory: copy it to keep it. */
  said(kind: number, bytes: Uint8Array): void;
}

// Checking some programs recurses past the 1 MB stack that Blood gives every module, and it has no setting.
const STACK = 64 << 20;

export async function connect(module: WebAssembly.Module, host: Host): Promise<Compiler> {
  const none = new Uint8Array();
  let message: Uint8Array = none;
  // Addresses arrive signed: `>>> 0` makes them positive past 2 GB.
  const view = (at: number, length: number) => new Uint8Array(compiler.memory.buffer, at >>> 0, length >>> 0);
  const calls: Record<string, WebAssembly.ImportValue> = {
    web_wait: () => (message = host.next()).length,
    web_take(at: number) {
      view(at, message.length).set(message);
      message = none; // the library is 46 MB: don't keep a second copy
    },
    web_give: (kind: number, at: number, length: number) => host.said(kind, view(at, length)),
  };
  const imports: WebAssembly.Imports = {};
  for (const { module: from, name } of WebAssembly.Module.imports(module)) {
    (imports[from] ??= {})[name] =
      calls[name] ??
      (() => {
        throw new Error(`the compiler called ${name}, which a page doesn't have`);
      });
  }
  const instance = await WebAssembly.instantiate(module, imports);
  const compiler = instance.exports as unknown as Compiler;
  const room = compiler.blood_alloc(STACK, 16) >>> 0;
  if (!room) throw new Error("not enough memory");
  compiler.__stack_pointer.value = (room + STACK) & ~15;
  return compiler;
}
