declare module 'bidi-js' {
  interface Bidi { getEmbeddingLevels(text: string, dir?: 'ltr' | 'rtl'): { levels: Uint8Array }; getMirroredCharacter(ch: string): string | null }
  export default function bidiFactory(): Bidi
}
