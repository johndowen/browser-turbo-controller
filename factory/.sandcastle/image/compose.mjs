import { existsSync, readFileSync } from "node:fs";

const IMAGE_DIR = new URL("./", import.meta.url);

export function imageSettings(text) {
  const parsed = JSON.parse(text);
  return {
    stack: parsed.imageStack ?? "node",
    projectLayer: parsed.imageProjectLayer,
  };
}

export function stackFile(stack) {
  if (!/^[a-z0-9-]+$/.test(stack)) {
    throw new Error(
      `factory.settings.json: imageStack "${stack}" is not a stack name.`,
    );
  }
  const file = new URL(`stacks/${stack}.Dockerfile`, IMAGE_DIR);
  if (!existsSync(file)) {
    throw new Error(`factory.settings.json: no stack layer named "${stack}".`);
  }
  return file;
}

export function composeDockerfile({ stack, projectLayerText }) {
  const read = (file) => readFileSync(file, "utf8").trimEnd();
  const stackText = read(stackFile(stack));
  const [from, ...rest] = stackText.split("\n");
  const parts = [
    from,
    read(new URL("base.Dockerfile", IMAGE_DIR)),
    rest.join("\n").trim(),
    projectLayerText?.trim() ?? "",
    read(new URL("agent.Dockerfile", IMAGE_DIR)),
  ];
  return `${parts.filter(Boolean).join("\n\n")}\n`;
}

export function composeFromSettings(settingsText, readProjectFile) {
  const { stack, projectLayer } = imageSettings(settingsText);
  const projectLayerText = projectLayer ? readProjectFile(projectLayer) : "";
  return composeDockerfile({ stack, projectLayerText });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = composeFromSettings(
    readFileSync("factory.settings.json", "utf8"),
    (p) => readFileSync(p, "utf8"),
  );
  process.stdout.write(out);
}
