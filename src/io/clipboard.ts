import clipboard from 'clipboardy';

export function readClipboard(): Promise<string> {
  return clipboard.read();
}

export function writeClipboard(text: string): Promise<void> {
  return clipboard.write(text);
}
