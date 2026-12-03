import {
  Client,
  collectPaginatedAPI,
  isFullBlock,
  isFullPage,
  type PageObjectResponse,
} from "@notionhq/client";
import PQueue from "p-queue";
import type { BlockNode } from "./types.ts";

const NO_RECURSE_TYPES = new Set(["child_page", "child_database"]);

export interface NotionSource {
  queryDatabase(databaseId: string): Promise<PageObjectResponse[]>;
  getBlockTree(blockId: string): Promise<BlockNode[]>;
}

export function createNotionSource(token: string): NotionSource {
  const client = new Client({ auth: token });
  const queue = new PQueue({ concurrency: 3, interval: 1000, intervalCap: 3 });

  async function getBlockTree(blockId: string): Promise<BlockNode[]> {
    const children = await queue.add(() =>
      collectPaginatedAPI(client.blocks.children.list, { block_id: blockId }),
    );
    return Promise.all(
      children.filter(isFullBlock).map(async (block) => ({
        block,
        children:
          block.has_children && !NO_RECURSE_TYPES.has(block.type)
            ? await getBlockTree(block.id)
            : [],
      })),
    );
  }

  return {
    async queryDatabase(databaseId) {
      const database = await queue.add(() =>
        client.databases.retrieve({ database_id: databaseId }),
      );
      if (!("data_sources" in database) || database.data_sources.length !== 1) {
        throw new Error(
          `Database ${databaseId} must have exactly one data source`,
        );
      }
      const dataSourceId = database.data_sources[0].id;
      const rows = await queue.add(() =>
        collectPaginatedAPI(client.dataSources.query, {
          data_source_id: dataSourceId,
        }),
      );
      return rows.map((row) => {
        if (!isFullPage(row)) {
          throw new Error(`Row ${row.id} in ${databaseId} is not a full page`);
        }
        return row;
      });
    },
    getBlockTree,
  };
}
