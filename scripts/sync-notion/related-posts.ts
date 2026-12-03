import { pipeline } from "@huggingface/transformers";

const NUM_SIMILAR_POSTS = 2;

export interface RelatedPost {
  id: string;
  similarity: number;
}

function normalise(vector: Float32Array): Float32Array {
  const length = Math.hypot(...vector);
  return length === 0 ? vector : vector.map((x) => x / length);
}

function dotProduct(a: Float32Array, b: Float32Array): number {
  return a.reduce((sum, value, i) => sum + value * b[i], 0);
}

async function embed(
  posts: { id: string; content: string }[],
): Promise<{ id: string; embedding: Float32Array }[]> {
  if (posts.length === 0) {
    return [];
  }

  const extractor = await pipeline(
    "feature-extraction",
    "sentence-transformers/all-MiniLM-L6-v2",
    { dtype: "fp32" },
  );
  const result = await extractor(
    posts.map((post) => post.content),
    { pooling: "mean", normalize: false },
  );
  const [height, width] = result.dims;
  const data = result.data as Float32Array;
  if (height !== posts.length) {
    throw new Error(`Expected ${posts.length} embeddings, got ${height}`);
  }

  return posts.map((post, i) => ({
    id: post.id,
    embedding: normalise(data.slice(i * width, (i + 1) * width)),
  }));
}

export async function computeRelatedPosts(
  posts: { id: string; content: string }[],
): Promise<Record<string, RelatedPost[]>> {
  const embeddings = await embed(posts);
  return Object.fromEntries(
    embeddings
      .map(
        (current) =>
          [
            current.id,
            embeddings
              .filter((other) => other.id !== current.id)
              .map((other) => ({
                id: other.id,
                similarity: dotProduct(current.embedding, other.embedding),
              }))
              .sort((a, b) => b.similarity - a.similarity)
              .slice(0, NUM_SIMILAR_POSTS)
              .filter((related) => related.similarity >= 0),
          ] as const,
      )
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}
