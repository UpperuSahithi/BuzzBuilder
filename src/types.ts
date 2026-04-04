export interface ProductInput {
  name: string;
  domain: string;
  description: string;
  targetAudience: string;
  budgetRange: string;
  brandTone: string;
  competitors: string[];
}

export interface CompetitorData {
  name: string;
  sentiment: number; // -1 to 1
  attributeGap: string;
  price: string;
}

export interface MarketingStrategy {
  slogan: string;
  strategy: string;
  channels: string[];
  budgetMix: { category: string; value: number }[];
  tags: string[];
  suggestedPrice: string;
  posterPrompt: string;
}

export interface ProjectionPoint {
  month: number;
  ourProfit: number;
  leaderProfit: number;
  ourSentiment: number;
  leaderSentiment: number;
}

export interface AnalysisResult {
  competitors: CompetitorData[];
  strategy: MarketingStrategy;
  projections: ProjectionPoint[];
  posterUrl?: string;
}
