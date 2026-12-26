import type { Treatment } from '~/engine/types';
import { SMALL, treatBlob } from '~/lib/treat';

type Job = { id: number; blob: Blob; treat: Treatment; drawing: boolean; max: number; grid: string };

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, blob, treat, drawing, max, grid } = e.data;
  try {
    self.postMessage({ id, blob: await treatBlob(blob, treat, drawing, max, grid, max <= SMALL) });
  } catch (error) {
    self.postMessage({ id, error: String(error) });
  }
};
