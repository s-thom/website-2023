import { getCollection, type CollectionEntry } from "astro:content";

export type PageEntry = CollectionEntry<"blog"> | CollectionEntry<"pages">;
export type ProjectEntry = CollectionEntry<"projects">;

type Comparator<T> = (a: T, b: T) => number;

function descending<T>(
  getter: (value: T) => string | number | null,
): Comparator<T> {
  return (a, b) => {
    const aValue = getter(a);
    const bValue = getter(b);
    if (typeof aValue === "number" || typeof bValue === "number") {
      return (Number(bValue) || 0) - (Number(aValue) || 0);
    }
    return (bValue ?? "").localeCompare(aValue ?? "");
  };
}

function dateDescending<T>(getter: (value: T) => string | null): Comparator<T> {
  return (a, b) => {
    const aTime = new Date(getter(a) ?? "").getTime();
    const bTime = new Date(getter(b) ?? "").getTime();
    return Number.isNaN(aTime) || Number.isNaN(bTime) ? 0 : bTime - aTime;
  };
}

function combine<T>(...comparators: Comparator<T>[]): Comparator<T> {
  return (a, b) => {
    for (const comparator of comparators) {
      const result = comparator(a, b);
      if (result !== 0) {
        return result;
      }
    }
    return 0;
  };
}

const comparePages = combine<PageEntry>(
  descending((entry) => entry.data.status),
  dateDescending((entry) => entry.data.published),
  dateDescending((entry) => entry.data.notionLastEdited),
  dateDescending((entry) => entry.data.created),
);

const compareProjects = combine<ProjectEntry>(
  (a, b) => (a.data.status ?? "").localeCompare(b.data.status ?? ""),
  descending((entry) => entry.data.sorting),
  dateDescending((entry) => entry.data.created),
);

export function entryRoute(entry: PageEntry): string {
  return entry.collection === "blog" ? `/blog/${entry.id}` : `/${entry.id}`;
}

export async function getBlogPosts(): Promise<CollectionEntry<"blog">[]> {
  return (await getCollection("blog")).sort(comparePages);
}

export async function getListedBlogPosts(): Promise<CollectionEntry<"blog">[]> {
  return (await getBlogPosts()).filter(
    (entry) => entry.data.status === "listed",
  );
}

export async function getPages(): Promise<CollectionEntry<"pages">[]> {
  return (await getCollection("pages")).sort(comparePages);
}

export async function getProjects(status?: string): Promise<ProjectEntry[]> {
  const projects = await getCollection(
    "projects",
    (entry) => status === undefined || entry.data.status === status,
  );
  return projects.sort(compareProjects);
}
