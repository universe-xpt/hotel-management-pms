import { BadRequestException, Body, Controller, Get, Logger, Post } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../common/current-user';
import { Roles } from '../common/roles';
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
  @Roles('owner', 'manager', 'frontdesk')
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
    const cleanMsg = body.message.trim();
    if (!cleanMsg || cleanMsg.length > 2000) {
      throw new BadRequestException('AI chat message must be between 1 and 2000 characters.');
    }
    return this.aiService.processQuery(user, cleanMsg, body.history);
  }

  @Get('properties-summary')
  @Roles('owner', 'manager', 'frontdesk')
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
