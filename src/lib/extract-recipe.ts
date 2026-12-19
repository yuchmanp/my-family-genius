// Turns a photo of a handwritten/printed recipe, or a URL to a recipe page,
// into a structured recipe (name + ingredient list + instructions) via
// Claude. Used by the "Scan from Photo" / "From URL" flows in the Recipes
// library (src/components/meal-plan/RecipesSection.tsx).

import Anthropic from "@anthropic-ai/sdk";

export interface ExtractedIngredient {
  name: string;
  quantity: string;
}

export interface ExtractedRecipe {
  name: string;
  ingredients: ExtractedIngredient[];
  instructions: string[];
}

const SUPPORTED_MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type SupportedMediaType = (typeof SUPPORTED_MEDIA_TYPES)[number];

function assertSupportedMediaType(mediaType: string): asserts mediaType is SupportedMediaType {
  if (!SUPPORTED_MEDIA_TYPES.includes(mediaType as SupportedMediaType)) {
    throw new Error("That photo format isn't supported — try a different photo (JPEG or PNG).");
  }
}

const RECIPE_JSON_SHAPE = `Respond with ONLY a single JSON object of the shape:
{"name": string, "ingredients": [{"name": string, "quantity": string}], "instructions": [string]}
or, if this isn't a readable recipe:
{"error": string}

No markdown fences, no commentary, no other text.`;

const INSTRUCTIONS_RULE =
  "- instructions: an array of preparation/cooking steps, in order, one step per array entry, ONLY if actual instructions are visible/present in the source. If the source has no instructions (e.g. it's just an ingredient list), use an empty array — do not invent or infer steps.";

const NO_INVENT_RULE =
  "Only use what is actually visible and legible in the source — never invent, guess, or substitute a different dish, ingredient, or quantity to fill a gap. If part of the text is illegible or missing, omit that part rather than making something up.";

const IMAGE_PROMPT = `This image is meant to be a photo of a recipe written or printed as text (not a photo of food). ${NO_INVENT_RULE}

First check whether the image actually shows readable recipe text. If it does NOT — wrong subject (e.g. a photo of food or something unrelated), or the handwriting/print is too illegible to read with confidence — respond with ONLY:
{"error": "<one short sentence saying what's wrong, e.g. 'This looks like a photo of food, not a recipe' or 'The handwriting is too unclear to read'>"}

Otherwise extract:
- name: a short recipe title. Use the title in the photo if there is one, otherwise a short, fitting one from the dish actually described in the visible ingredients — never a dish you're merely guessing at.
- ingredients: an array of { name, quantity }, using ONLY ingredients actually listed in the photo. Split each ingredient line into the item name and its quantity/unit (e.g. "2 cups flour" -> name "flour", quantity "2 cups"). If a line has no quantity, use an empty string for quantity. Keep ingredient names in whatever language the recipe is written in (do not translate).
${INSTRUCTIONS_RULE} Keep instructions in whatever language the recipe is written in (do not translate).

${RECIPE_JSON_SHAPE}`;

function urlPrompt(url: string): string {
  return `Fetch this page and read it as a recipe: ${url}

${NO_INVENT_RULE}

First check whether the fetch succeeded and the page actually contains a readable recipe. If it did NOT — the page couldn't be fetched (including a site that blocks automated fetching, which is common on large recipe/publisher sites), it's paywalled, or it isn't a recipe (e.g. a category listing, an article with no recipe, a 404) — respond with ONLY:
{"error": "<one short plain-language sentence a home cook would understand — no technical error codes or jargon — e.g. 'That site doesn't allow automatic reading — try a different recipe site, or scan a photo of the recipe instead' or 'That page doesn't contain a recipe'>"}

Otherwise extract:
- name: the recipe's title as given on the page.
- ingredients: an array of { name, quantity }, using ONLY ingredients actually listed on the page (ignore "you might also like" / related-recipe sections). Split each ingredient line into the item name and its quantity/unit (e.g. "2 cups flour" -> name "flour", quantity "2 cups"). If a line has no quantity, use an empty string for quantity. Keep ingredient names in whatever language the page is written in (do not translate).
${INSTRUCTIONS_RULE} Ignore unrelated page content (comments, ads, other recipes). Keep instructions in whatever language the page is written in (do not translate).

${RECIPE_JSON_SHAPE}`;
}

function parseJsonResponse(text: string, notFoundMessage: string): ExtractedRecipe {
  // Models sometimes wrap JSON in a markdown fence despite instructions not
  // to; strip fences if present before parsing.
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const raw = fenceMatch ? fenceMatch[1] : text;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    throw new Error(notFoundMessage);
  }

  if (
    typeof parsed === "object" &&
    parsed !== null &&
    "error" in parsed &&
    typeof (parsed as { error: unknown }).error === "string"
  ) {
    throw new Error((parsed as { error: string }).error);
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("name" in parsed) ||
    !("ingredients" in parsed) ||
    typeof (parsed as { name: unknown }).name !== "string" ||
    !Array.isArray((parsed as { ingredients: unknown }).ingredients)
  ) {
    throw new Error(notFoundMessage);
  }

  const { name, ingredients, instructions } = parsed as {
    name: string;
    ingredients: unknown[];
    instructions?: unknown;
  };

  const cleanIngredients: ExtractedIngredient[] = ingredients
    .filter(
      (i): i is { name: unknown; quantity?: unknown } =>
        typeof i === "object" && i !== null && "name" in i
    )
    .map((i) => ({
      name: String(i.name ?? "").trim(),
      quantity: String(i.quantity ?? "").trim(),
    }))
    .filter((i) => i.name.length > 0);

  if (cleanIngredients.length === 0) {
    throw new Error(notFoundMessage);
  }

  const cleanInstructions: string[] = Array.isArray(instructions)
    ? instructions.map((step) => String(step ?? "").trim()).filter((step) => step.length > 0)
    : [];

  return {
    name: name.trim() || "Untitled recipe",
    ingredients: cleanIngredients,
    instructions: cleanInstructions,
  };
}

async function callClaudeForRecipe(
  content: Anthropic.MessageParam["content"],
  tools: Anthropic.ToolUnion[] | undefined,
  notFoundMessage: string
): Promise<ExtractedRecipe> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured on the server.");

  const client = new Anthropic({ apiKey });

  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model: "claude-sonnet-5",
      max_tokens: 2048,
      tools,
      messages: [{ role: "user", content }],
    });
  } catch (err) {
    // Surface known failure modes with a message the user can actually act on;
    // an invalid/expired key or a 5xx from Anthropic would otherwise show up
    // as a raw SDK error string.
    if (err instanceof Anthropic.APIError) {
      if (err.status === 401) throw new Error("The recipe-scan service isn't set up correctly. Ask whoever set up the app to check the API key.");
      if (err.status === 429) throw new Error("Too many scans right now — wait a minute and try again.");
      if (err.status && err.status >= 500) throw new Error("The recipe-scan service is temporarily down. Try again in a bit.");
    }
    throw new Error("Couldn't reach the recipe-scan service. Check your connection and try again.");
  }

  const textBlock = response.content.find((block) => block.type === "text");
  if (!textBlock || textBlock.type !== "text") {
    throw new Error(notFoundMessage);
  }

  return parseJsonResponse(textBlock.text, notFoundMessage);
}

export async function extractRecipeFromImage(
  imageBase64: string,
  mediaType: string
): Promise<ExtractedRecipe> {
  assertSupportedMediaType(mediaType);

  return callClaudeForRecipe(
    [
      { type: "image", source: { type: "base64", media_type: mediaType, data: imageBase64 } },
      { type: "text", text: IMAGE_PROMPT },
    ],
    undefined,
    "Could not read a recipe from that photo. Try a clearer, well-lit shot."
  );
}

export async function extractRecipeFromUrl(url: string): Promise<ExtractedRecipe> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url.trim());
  } catch {
    throw new Error("That doesn't look like a valid URL.");
  }
  if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
    throw new Error("That doesn't look like a valid URL.");
  }

  return callClaudeForRecipe(
    urlPrompt(parsedUrl.toString()),
    // Anthropic fetches the page on its own infrastructure (not ours), so
    // this carries no SSRF exposure to our servers. max_uses caps it to the
    // one page (plus a couple of redirects); max_content_tokens keeps a
    // large page from ballooning cost/context.
    [
      {
        type: "web_fetch_20260318",
        name: "web_fetch",
        max_uses: 3,
        max_content_tokens: 20000,
      } satisfies Anthropic.WebFetchTool20260318,
    ],
    "Couldn't read a recipe from that page. Check the link and try again."
  );
}
