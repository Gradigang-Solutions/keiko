const indent = (lines) => lines.map((line) => (line ? `  ${line}` : line)).join('\n')

export default {
  getReleaseLine: ({ summary }) => {
    const [first, ...rest] = summary.trim().split('\n')
    return rest.length > 0 ? `- ${first}\n${indent(rest)}` : `- ${first}`
  },
  getDependencyReleaseLine: () => '',
}
