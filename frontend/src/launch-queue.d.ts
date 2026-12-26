/** Chrome and Edge hand over a file when you open it with an installed site. */
interface Window {
  launchQueue?: {
    setConsumer(consumer: (params: { files: { getFile(): Promise<File> }[] }) => void): void;
  };
}
