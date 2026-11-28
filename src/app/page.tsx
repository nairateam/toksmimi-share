import { Workbench } from "@/components/workbench";
import { StoreError, categories } from "@/lib/woo";

// Always fresh: categories come from the store, and the page sits behind the passcode.
export const dynamic = "force-dynamic";

export default async function Home() {
  let list: Awaited<ReturnType<typeof categories>> = [];
  let storeError: string | null = null;
  try {
    list = await categories();
  } catch (error) {
    storeError = error instanceof StoreError ? error.message : "Couldn’t reach the store.";
  }
  return <Workbench categories={list} storeError={storeError} />;
}
