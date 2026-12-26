import type { Treatment } from '~/engine/types';
import { treatBlob } from '~/lib/treat';

type Job = { id: number; blob: Blob; treat: Treatment; drawing: boolean; max: number };

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, blob, treat, drawing, max } = e.data;
  try {
    self.postMessage({ id, blob: await treatBlob(blob, treat, drawing, max) });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
