// balls.json을 둘로 나눈다. list.json은 첫 화면에 바로 필요한 것, rest.json은 사진 원본 주소와 출처(나중에 받는다)
// balls.json이 바뀌면 다시 돌린다: bun tools/split.ts
const dir = `${import.meta.dir}/../data`;
const { balls, ...head } = await Bun.file(`${dir}/balls.json`).json();
const rest: Record<string, [string, string]> = {};
const list = balls.map(({ photo, source, ...ball }: Record<string, unknown>) => {
  rest[ball.id as string] = [(photo as string) ?? "", (source as string) ?? ""];
  return photo ? ball : { ...ball, bare: true };
});
await Bun.write(`${dir}/list.json`, JSON.stringify({ ...head, balls: list }));
await Bun.write(`${dir}/rest.json`, JSON.stringify(rest));
console.log(list.length, "공,", list.filter((b: { bare?: boolean }) => b.bare).length, "사진 없음");
