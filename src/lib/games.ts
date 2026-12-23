import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  siteConfig,
  VALID_CATEGORY_IDS,
  VALID_DEVICES,
  type CategoryId,
  type DeviceType,
} from "../config/site";

export interface KidIdeaMeta {
  spark: string;
  sparkEn: string;
  note?: string;
  noteEn?: string;
}

export interface StoreLinks {
  appStore?: string;
  googlePlay?: string;
}

export type Game = {
  id: string;
  title: string;
  titleEn: string;
  shortDescription: string;
  shortDescriptionEn: string;
  description: string;
  descriptionEn: string;
  howToPlay: string;
  howToPlayEn: string;
  tips?: string;
  tipsEn?: string;
  tags: string[];
  categories: CategoryId[];
  devices: DeviceType[];
  author: string;
  orientation: "portrait" | "landscape";
  aspectRatio: string;
  thumbnail?: string;
  externalUrl?: string;
  landingUrl?: string;
  storeLinks?: StoreLinks;
  featured?: boolean;
  featuredPitch?: string;
  featuredPitchEn?: string;
  isNew?: boolean;
  kidIdea?: KidIdeaMeta;
  publishedAt: string;
};

const gamesDirectory = join(process.cwd(), "public", "games");
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const ratioPattern = /^\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(data: Record<string, unknown>, key: string, gamePath: string): string {
  const value = data[key];
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${gamePath}/game.json: "${key}" must be a non-empty string.`);
  }
  return value.trim();
}

function optionalString(data: Record<string, unknown>, key: string, gamePath: string): string | undefined {
  const value = data[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${gamePath}/game.json: "${key}" must be a non-empty string when provided.`);
  }
  return value.trim();
}

function optionalUrl(data: Record<string, unknown>, key: string, gamePath: string): string | undefined {
  const value = optionalString(data, key, gamePath);
  if (value !== undefined && !/^https?:\/\//.test(value)) {
    throw new Error(`${gamePath}/game.json: "${key}" must be a valid http(s) URL when provided.`);
  }
  return value;
}

function validateGame(data: unknown, directoryName: string): Game {
  const gamePath = `public/games/${directoryName}`;
  if (!isRecord(data)) {
    throw new Error(`${gamePath}/game.json: expected a JSON object.`);
  }

  const id = requiredString(data, "id", gamePath);
  if (!slugPattern.test(id) || id !== directoryName) {
    throw new Error(`${gamePath}/game.json: "id" must be a URL-safe slug matching its directory.`);
  }

  const title = requiredString(data, "title", gamePath);
  const titleEn = optionalString(data, "titleEn", gamePath) ?? title;
  const description = requiredString(data, "description", gamePath);
  const descriptionEn = optionalString(data, "descriptionEn", gamePath) ?? description;
  const shortDescription =
    optionalString(data, "shortDescription", gamePath) ??
    (description.length > 56 ? `${description.slice(0, 56)}…` : description);
  const shortDescriptionEn = optionalString(data, "shortDescriptionEn", gamePath) ?? shortDescription;
  const howToPlay = requiredString(data, "howToPlay", gamePath);
  const howToPlayEn = optionalString(data, "howToPlayEn", gamePath) ?? howToPlay;
  const tips = optionalString(data, "tips", gamePath);
  const tipsEn = optionalString(data, "tipsEn", gamePath);
  const author = requiredString(data, "author", gamePath);
  const orientation = requiredString(data, "orientation", gamePath);
  const aspectRatio = requiredString(data, "aspectRatio", gamePath);
  const publishedAt = requiredString(data, "publishedAt", gamePath);
  const tags = data.tags;

  if (orientation !== "portrait" && orientation !== "landscape") {
    throw new Error(`${gamePath}/game.json: "orientation" must be "portrait" or "landscape".`);
  }
  if (!ratioPattern.test(aspectRatio)) {
    throw new Error(`${gamePath}/game.json: "aspectRatio" must be a ratio such as "3/4".`);
  }
  const parsedDate = new Date(`${publishedAt}T00:00:00Z`);
  if (!datePattern.test(publishedAt) || Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== publishedAt) {
    throw new Error(`${gamePath}/game.json: "publishedAt" must use YYYY-MM-DD.`);
  }
  if (!Array.isArray(tags) || tags.length === 0 || tags.some((tag) => typeof tag !== "string" || !tag.trim())) {
    throw new Error(`${gamePath}/game.json: "tags" must be a non-empty array of strings.`);
  }

  let categories: CategoryId[] = ["quick-play"];
  if (data.categories !== undefined) {
    if (
      !Array.isArray(data.categories) ||
      data.categories.length === 0 ||
      data.categories.some((cat) => typeof cat !== "string" || !VALID_CATEGORY_IDS.includes(cat as CategoryId))
    ) {
      throw new Error(`${gamePath}/game.json: "categories" must contain valid CategoryId values.`);
    }
    categories = data.categories as CategoryId[];
  }

  let devices: DeviceType[] = ["pc", "tablet", "mobile"];
  if (data.devices !== undefined) {
    if (
      !Array.isArray(data.devices) ||
      data.devices.length === 0 ||
      data.devices.some((dev) => typeof dev !== "string" || !VALID_DEVICES.includes(dev as DeviceType))
    ) {
      throw new Error(`${gamePath}/game.json: "devices" must contain "pc", "tablet", or "mobile".`);
    }
    devices = data.devices as DeviceType[];
  }

  if (data.thumbnail !== undefined && (typeof data.thumbnail !== "string" || !data.thumbnail.startsWith(`/games/${id}/`))) {
    throw new Error(`${gamePath}/game.json: "thumbnail" must be a local path inside the game's directory.`);
  }

  const externalUrl = optionalUrl(data, "externalUrl", gamePath);
  const landingUrl = optionalUrl(data, "landingUrl", gamePath);

  let storeLinks: StoreLinks | undefined;
  if (data.storeLinks !== undefined) {
    if (!isRecord(data.storeLinks)) {
      throw new Error(`${gamePath}/game.json: "storeLinks" must be an object.`);
    }
    const appStore = optionalUrl(data.storeLinks, "appStore", gamePath);
    const googlePlay = optionalUrl(data.storeLinks, "googlePlay", gamePath);
    if (appStore || googlePlay) {
      storeLinks = { ...(appStore ? { appStore } : {}), ...(googlePlay ? { googlePlay } : {}) };
    }
  }

  let kidIdea: KidIdeaMeta | undefined;
  if (data.kidIdea !== undefined) {
    if (!isRecord(data.kidIdea)) {
      throw new Error(`${gamePath}/game.json: "kidIdea" must be an object.`);
    }
    kidIdea = {
      spark: requiredString(data.kidIdea, "spark", gamePath),
      sparkEn: optionalString(data.kidIdea, "sparkEn", gamePath) ?? requiredString(data.kidIdea, "spark", gamePath),
      ...(optionalString(data.kidIdea, "note", gamePath) ? { note: optionalString(data.kidIdea, "note", gamePath) } : {}),
      ...(optionalString(data.kidIdea, "noteEn", gamePath) ? { noteEn: optionalString(data.kidIdea, "noteEn", gamePath) } : {}),
    };
  }

  const featured = typeof data.featured === "boolean" ? data.featured : false;
  const isNew = typeof data.isNew === "boolean" ? data.isNew : false;
  const featuredPitch = optionalString(data, "featuredPitch", gamePath);
  const featuredPitchEn = optionalString(data, "featuredPitchEn", gamePath);

  return {
    id,
    title,
    titleEn,
    shortDescription,
    shortDescriptionEn,
    description,
    descriptionEn,
    howToPlay,
    howToPlayEn,
    author,
    orientation,
    aspectRatio,
    publishedAt,
    tags: tags.map((tag) => (tag as string).trim()),
    categories,
    devices,
    featured,
    isNew,
    ...(tips ? { tips } : {}),
    ...(tipsEn ? { tipsEn } : {}),
    ...(typeof data.thumbnail === "string" ? { thumbnail: data.thumbnail } : {}),
    ...(externalUrl ? { externalUrl } : {}),
    ...(landingUrl ? { landingUrl } : {}),
    ...(storeLinks ? { storeLinks } : {}),
    ...(featuredPitch ? { featuredPitch } : {}),
    ...(featuredPitchEn ? { featuredPitchEn } : {}),
    ...(kidIdea ? { kidIdea } : {}),
  };
}

export function getGames(): Game[] {
  if (!statSync(gamesDirectory, { throwIfNoEntry: false })?.isDirectory()) {
    throw new Error(`Game directory not found: ${gamesDirectory}`);
  }

  return readdirSync(gamesDirectory, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const directory = join(gamesDirectory, entry.name);
      const metadataPath = join(directory, "game.json");
      const gameFilePath = join(directory, "game.html");
      if (!statSync(metadataPath, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`Missing metadata file: public/games/${entry.name}/game.json`);
      }

      let data: unknown;
      try {
        data = JSON.parse(readFileSync(metadataPath, "utf8"));
      } catch (error) {
        throw new Error(`Could not parse public/games/${entry.name}/game.json: ${String(error)}`);
      }
      const validated = validateGame(data, entry.name);
      if (!validated.externalUrl && !statSync(gameFilePath, { throwIfNoEntry: false })?.isFile()) {
        throw new Error(`Missing game file: public/games/${entry.name}/game.html`);
      }
      return validated;
    })
    .sort((left, right) => right.publishedAt.localeCompare(left.publishedAt) || left.title.localeCompare(right.title));
}

export function getInitialPlayCount(gameId: string): number {
  return siteConfig.initialStats.games[gameId] ?? 100;
}

export function getFeaturedGame(games: Game[]): Game | undefined {
  if (games.length === 0) return undefined;
  return [...games].sort(
    (a, b) =>
      getInitialPlayCount(b.id) - getInitialPlayCount(a.id) ||
      b.publishedAt.localeCompare(a.publishedAt) ||
      a.title.localeCompare(b.title),
  )[0];
}

export function getKidIdeaGames(games: Game[]): Game[] {
  return games.filter((g) => g.kidIdea || g.categories.includes("kid-ideas"));
}
