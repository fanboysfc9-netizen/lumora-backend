import { ArticleSearchResult, WikipediaArticle } from './articles.service'

export type SafetyReview = 'allow' | 'block' | 'unavailable'
export type TextSafetyReviewer = (text: string) => Promise<SafetyReview>

export function articleSearchSafetyText(articles: ArticleSearchResult[]): string {
  return articles.map((article, index) =>
    `Article ${index + 1}: ${article.title}\n${article.description}\n${article.excerpt}`
  ).join('\n\n')
}

export function articleSafetyText(article: WikipediaArticle): string {
  const sections = article.sections.flatMap((section) => [section.heading, ...section.paragraphs])
  const related = article.related.map((item) => `${item.title}\n${item.description}\n${item.excerpt}`)
  return [`Title: ${article.title}`, article.description, ...sections, ...related].filter(Boolean).join('\n\n')
}

export async function reviewArticleSearchResults(
  articles: ArticleSearchResult[],
  reviewer: TextSafetyReviewer
): Promise<SafetyReview> {
  if (!articles.length) return 'allow'
  return reviewer(articleSearchSafetyText(articles))
}

export async function reviewArticle(
  article: WikipediaArticle,
  reviewer: TextSafetyReviewer
): Promise<SafetyReview> {
  const text = articleSafetyText(article)
  for (let offset = 0; offset < text.length; offset += 10000) {
    const result = await reviewer(text.slice(offset, offset + 10000))
    if (result !== 'allow') return result
  }
  return 'allow'
}
