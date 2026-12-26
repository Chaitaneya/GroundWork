// A page link opens the document in a new tab. The words to mark travel
// through this browser's storage, so they stay out of the address bar.

import { device } from "./tool/lib/store";

const NAME = "groundwork_find";

interface Find {
  id: number;
  page: number;
  quote: string;
}

export function openAt(id: number, page: number, quote: string) {
  device.setItem(NAME, JSON.stringify({ id, page, quote } satisfies Find));
}

export function readFind(id: number, page: number): string | null {
  try {
    const find = JSON.parse(device.getItem(NAME) ?? "null") as Find | null;
    return find?.id === id && find.page === page ? find.quote : null;
  } catch {
    return null;
  }
}

export const clearFind = () => device.removeItem(NAME);
