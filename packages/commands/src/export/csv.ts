// The BOM makes Excel and Numbers read UTF-8 instead of the system's legacy encoding.
export const csvText = (content: string) => `\uFEFF${content}`
