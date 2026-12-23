declare module 'mammoth' {
  interface MammothInput {
    arrayBuffer: ArrayBuffer;
  }

  interface MammothResult {
    value: string;
    messages: Array<{ type: string; message: string }>;
  }

  export function extractRawText(input: MammothInput): Promise<MammothResult>;
}
