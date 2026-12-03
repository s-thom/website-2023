export const PAGES_DATABASE_ID = "4e043a71-8fe5-48a1-b460-ed69366d567d";
export const PROJECTS_DATABASE_ID = "0bc7703e-9638-4c98-a557-94774b967247";

export const ROOT_PAGE_ID = "25c54908-c86d-426c-a1c7-af314e09d74b";
export const BLOG_PAGE_ID = "13389202-34aa-41c3-8bdd-dcda10f24840";

export const ROUTE_OVERRIDES: Record<string, string> = {
  [BLOG_PAGE_ID]: "blog",
  [ROOT_PAGE_ID]: "",
};

export const OVERRIDE_COMPONENTS = new Set([
  "AboutLinks",
  "BlogCollection",
  "MockWeb3IsAScamButton",
  "ProjectsCollection",
  "RawHTML",
  "ShaderPlayground",
  "Trunic",
]);

export const CONTENT_DIR = "src/content";
export const DRAFTS_DIR = ".drafts";
export const STAGING_DIR = ".astro/notion-sync";
export const RELATED_POSTS_FILE = "related-posts.json";
export const UNLISTED_PATHS_FILE = "unlisted-paths.json";
