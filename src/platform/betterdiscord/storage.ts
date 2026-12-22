const data = () => (globalThis as any).BdApi.Data;
export async function get(key: string) { return data().load("QuestUI", key === "QuestUI:ignored-quests:v1" ? "ignored-ptb" : key); }
export function update(key: string, modify: (current: unknown) => unknown) {
    const value = modify(data().load("QuestUI", key === "QuestUI:ignored-quests:v1" ? "ignored-ptb" : key));
    data().save("QuestUI", key === "QuestUI:ignored-quests:v1" ? "ignored-ptb" : key, value);
    return value;
}
