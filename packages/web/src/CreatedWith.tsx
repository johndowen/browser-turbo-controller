export function CreatedWith({ name }: { name?: string | null | undefined }) {
  if (name === null || name === undefined) return null;
  const words = `Created with ${name === "" ? "AI" : name}`;
  return (
    <span className="created-with" title={words}>
      {words}
    </span>
  );
}
