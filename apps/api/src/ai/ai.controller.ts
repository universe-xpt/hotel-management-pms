import { Controller, Post, Get, Body, Logger } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/current-user';
import { AiService, PropertyLiveSummary, RagSnippet, PMS_KNOWLEDGE_BASE } from './ai.service';

export interface AiChatDto {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

@Controller('ai')
export class AiController {
  private readonly logger = new Logger('AiController');

  constructor(private readonly aiService: AiService) {}

  @Post('chat')
  async chat(
    @CurrentUser() user: AuthUser,
    @Body() body: AiChatDto,
  ) {
    if (!body?.message || typeof body.message !== 'string') {
      return {
        answer: 'Please provide a valid question or message.',
        relatedProperties: [],
        ragArticles: [],
      };
    }
    return this.aiService.processQuery(user, body.message, body.history);
  }

  @Get('properties-summary')
  async getPropertiesSummary(
    @CurrentUser() user: AuthUser,
  ): Promise<{ properties: PropertyLiveSummary[] }> {
    const properties = await this.aiService.getOwnerPropertiesSummary(user);
    return { properties };
  }

  @Get('knowledge')
  getKnowledgeBase(): { articles: Pick<RagSnippet, 'id' | 'title' | 'category' | 'keywords'>[] } {
    return {
      articles: PMS_KNOWLEDGE_BASE.map((item) => ({
        id: item.id,
        title: item.title,
        category: item.category,
        keywords: item.keywords,
      })),
    };
  }
}
