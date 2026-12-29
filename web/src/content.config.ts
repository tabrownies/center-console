import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";
import { GAME_ORIGINS, GAME_TAGS } from "./data/game_tags";

const games = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/games" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      briefDescription: z.string(),
      minimumPlayers: z.number().int().min(1),
      maximumPlayers: z.number().int().min(1),
      recommendedPlayers: z.string().optional(),
      screenshots: z
        .array(
          z.object({
            image: image(),
            description: z.string(),
          })
        )
        .default([]),
      accent: z.string(),
      origin: z.enum(GAME_ORIGINS),
      priceCents: z.number().int().nonnegative(),
      tags: z.array(z.enum(GAME_TAGS)).min(1),
    }),
});

export const collections = { games };
