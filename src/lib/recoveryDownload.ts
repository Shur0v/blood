const BUFFER_LIMIT = 128 * 1024 * 1024;

type DownloadProgress = { received: number; total: number | null };
type SavePicker = (options: { suggestedName: string }) => Promise<{
  createWritable(): Promise<WritableStream<Uint8Array>>;
}>;

export function chooseRecoveryFile(filename: string) {
  const picker = (window as Window & { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  return typeof picker === 'function' ? picker.call(window, { suggestedName: filename }) : undefined;
}

export async function transferRecoveryFile(
  response: Response,
  onProgress: (progress: DownloadProgress) => void,
  destination?: WritableStream<Uint8Array>,
): Promise<Blob | 'saved' | 'browser-download'> {
  const length = Number(response.headers.get('Content-Length'));
  const total = Number.isSafeInteger(length) && length > 0 ? length : null;
  const body = response.body;
  if (!body) {
    await destination?.abort();
    throw new Error('The server did not return a download stream.');
  }
  if (!destination && (total === null || total > BUFFER_LIMIT)) {
    await body.cancel();
    return 'browser-download';
  }

  const reader = body.getReader();
  const writer = destination?.getWriter();
  const chunks: ArrayBuffer[] = [];
  let received = 0;
  let lastUpdate = 0;

  try {
    onProgress({ received, total });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (total !== null && received > total) throw new Error('The received file exceeds the expected size.');
      if (writer) await writer.write(value);
      else chunks.push(Uint8Array.from(value).buffer);
      if (Date.now() - lastUpdate >= 100) {
        onProgress({ received, total });
        lastUpdate = Date.now();
      }
    }
    if (received === 0 || (total !== null && received !== total)) throw new Error('The download ended before the full file arrived.');
    await writer?.close();
    onProgress({ received, total });
    return writer ? 'saved' : new Blob(chunks, { type: 'application/octet-stream' });
  } catch (error) {
    await Promise.allSettled([reader.cancel(), writer?.abort()]);
    throw error;
  } finally {
    reader.releaseLock();
    writer?.releaseLock();
  }
}

export function recoveryBytes(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  const index = bytes > 0 ? Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1) : 0;
  return (bytes / 1024 ** index).toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' ' + units[index];
}
