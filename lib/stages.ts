
export const STAGES = [
  {
    code: "foundational",
    name: "Foundational",
    classes: "Classes 1–2",
    minClass: 1,
    maxClass: 2,
  },
  {
    code: "preparatory",
    name: "Preparatory",
    classes: "Classes 3–5",
    minClass: 3,
    maxClass: 5,
  },
  {
    code: "middle",
    name: "Middle",
    classes: "Classes 6–8",
    minClass: 6,
    maxClass: 8,
  },
  {
    code: "secondary",
    name: "Secondary",
    classes: "Classes 9–12",
    minClass: 9,
    maxClass: 12,
  },
] as const;

export type StageCode =
  (typeof STAGES)[number]["code"];

export type LanguageCode = "en" | "hi" | "sa";

export const LANGUAGES = [
  { code: "en", name: "English" },
  { code: "hi", name: "Hindi" },
  { code: "sa", name: "Sanskrit" },
] as const;

export function isStageCode(
  value: unknown
): value is StageCode {
  return (
    typeof value === "string" &&
    STAGES.some((stage) => stage.code === value)
  );
}

export function isLanguageCode(
  value: unknown
): value is LanguageCode {
  return (
    typeof value === "string" &&
    LANGUAGES.some(
      (language) => language.code === value
    )
  );
}

export function stageFromClass(
  value: number
): StageCode {
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > 12
  ) {
    throw new RangeError(
      "Class number must be an integer between 1 and 12."
    );
  }

  const stage = STAGES.find(
    (item) =>
      value >= item.minClass &&
      value <= item.maxClass
  );

  if (!stage) {
    throw new Error(
      "Unable to determine the educational stage."
    );
  }

  return stage.code;
}

export function stageName(
  value: StageCode
): string {
  return stageDetails(value).name;
}

export function stageDetails(
  value: StageCode
) {
  const stage = STAGES.find(
    (item) => item.code === value
  );

  if (!stage) {
    throw new Error("Invalid educational stage.");
  }

  return stage;
}

export function getStageForClass(
  classNumber: number
) {
  const code = stageFromClass(classNumber);

  return stageDetails(code);
}
