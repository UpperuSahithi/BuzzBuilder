import { GoogleGenAI, Type, Modality, ThinkingLevel } from "@google/genai";
import { ProductInput, AnalysisResult, CompetitorData, MarketingStrategy, ProjectionPoint } from "../types";

// Initialize with a function to ensure we get the latest key if needed
const getAI = () => new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function performFullAnalysis(input: ProductInput): Promise<AnalysisResult> {
  const ai = getAI();
  
  // Use gemini-3-flash-preview for free-tier compatible complex analysis
  const model = "gemini-3-flash-preview";
  
  const prompt = `
    Analyze the following product and market using real-time data:
    Product Name: ${input.name}
    Domain: ${input.domain}
    Description: ${input.description}
    Target Audience: ${input.targetAudience}
    Budget Range: ${input.budgetRange}
    Brand Tone: ${input.brandTone}
    Initial Competitors: ${input.competitors.join(", ")}

    Tasks:
    1. Identify at least 5 top competitors in this domain if not provided. Use Google Search to find current market leaders.
    2. For each competitor, estimate public sentiment polarity (-1 to 1), identify their attribute gap (what they lack), and their typical pricing.
    3. Generate a catchy, translatable slogan fitting current social media trends (Twitter, Instagram, TikTok).
    4. Develop a unique marketing strategy and suggest specific advertising channels.
    5. Recommend a budget distribution (percentages) for: Social Media, Influencers, SEM, Broadcast, Offline (Flyers/Posters).
    6. Suggest a competitive selling price based on economic principles and competitor pricing.
    7. Generate a detailed prompt for an AI image generator to create a marketing poster.
    8. Generate 24 months of projections for Profit Margin and Sentiment Polarity for both this product and the market leader.
    
    Return the data in the following JSON format:
    {
      "competitors": [
        { "name": "string", "sentiment": number, "attributeGap": "string", "price": "string" }
      ],
      "strategy": {
        "slogan": "string",
        "strategy": "string",
        "channels": ["string"],
        "budgetMix": [{ "category": "string", "value": number }],
        "tags": ["string"],
        "suggestedPrice": "string",
        "posterPrompt": "string"
      },
      "projections": [
        { "month": number, "ourProfit": number, "leaderProfit": number, "ourSentiment": number, "leaderSentiment": number }
      ]
    }
  `;

  const response = await ai.models.generateContent({
    model: model,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      tools: [{ googleSearch: {} }],
    }
  });

  const result = JSON.parse(response.text || "{}") as AnalysisResult;

  // Image generation will be handled separately by the UI to allow custom config
  return result;
}

export async function generateMarketingPoster(
  prompt: string, 
  aspectRatio: string = "3:4", 
  imageSize: string = "1K"
): Promise<string | undefined> {
  const ai = getAI();
  // Use gemini-2.5-flash-image for free-tier compatible image generation
  const model = "gemini-2.5-flash-image";
  
  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: {
        parts: [{ text: prompt }]
      },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio as any
        }
      }
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (error) {
    console.error("Image generation failed:", error);
    
    // Fallback to gemini-2.5-flash-image if generation fails
    try {
      const fallbackResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash-image",
        contents: {
          parts: [{ text: prompt }]
        },
        config: {
          imageConfig: {
            aspectRatio: aspectRatio as any
          }
        }
      });
      for (const part of fallbackResponse.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          return `data:image/png;base64,${part.inlineData.data}`;
        }
      }
    } catch (fallbackError) {
      console.error("Fallback image generation failed:", fallbackError);
    }
  }
  return undefined;
}

export async function editMarketingImage(
  base64Image: string,
  prompt: string,
  aspectRatio: string = "3:4"
): Promise<string | undefined> {
  const ai = getAI();
  const model = "gemini-2.5-flash-image";
  
  try {
    const response = await ai.models.generateContent({
      model: model,
      contents: {
        parts: [
          { inlineData: { data: base64Image.includes(',') ? base64Image.split(',')[1] : base64Image, mimeType: "image/png" } },
          { text: prompt }
        ]
      },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio as any
        }
      }
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (error) {
    console.error("Image editing failed:", error);
  }
  return undefined;
}

export async function getQuickInsight(query: string): Promise<string> {
  const ai = getAI();
  // Use gemini-3-flash-preview for fast, free-tier compatible tasks
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: query,
  });
  return response.text || "No insight available.";
}
