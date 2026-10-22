import type { TopicNode } from '@keiko/commands'
import { isWithinTopic } from '@keiko/core'

export type TreeNode = TopicNode

export function findInTree(nodes: readonly TreeNode[], id: string): TreeNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = findInTree(node.children, id)
    if (found) return found
  }
  return undefined
}

function byMastery(a: TreeNode, b: TreeNode) {
  const known = (node: TreeNode) => (node.cards > 0 ? node.mastery : -1)
  return known(b) - known(a) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
}

/** The rows shown: open nodes' children, or every match and its parents while filtering. */
export function rowsOf(nodes: readonly TreeNode[], open: ReadonlySet<string>, filter: string) {
  const rows: { node: TreeNode; depth: number }[] = []
  const needle = filter.trim().toLowerCase()
  const matches = (node: TreeNode): boolean =>
    `${node.path} ${node.title ?? ''}`.toLowerCase().includes(needle) || node.children.some(matches)
  const visit = (list: readonly TreeNode[], depth: number) => {
    for (const node of list.toSorted(byMastery)) {
      if (needle && !matches(node)) continue
      rows.push({ node, depth })
      if (needle || open.has(node.id)) visit(node.children, depth + 1)
    }
  }
  visit(nodes, 0)
  return rows
}

/** The ids of the nodes that hold `path`, itself included. */
export function ancestorsOf(nodes: readonly TreeNode[], path: string): string[] {
  const ids: string[] = []
  const walk = (list: readonly TreeNode[]) => {
    for (const node of list) {
      if (isWithinTopic(path, node.path)) {
        ids.push(node.id)
        walk(node.children)
      }
    }
  }
  walk(nodes)
  return ids
}

export const withMaterial = (node: TreeNode): boolean =>
  node.hasMaterial || node.children.some(withMaterial)

export const countAll = (node: TreeNode): number =>
  node.children.reduce((sum, child) => sum + 1 + countAll(child), 0)

export const countMaterial = (node: TreeNode): number =>
  node.children.reduce((sum, child) => sum + (child.hasMaterial ? 1 : 0) + countMaterial(child), 0)
