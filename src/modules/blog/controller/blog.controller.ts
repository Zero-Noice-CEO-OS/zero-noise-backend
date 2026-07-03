import { Controller, Get, Query, Param } from '@nestjs/common';
import { BlogService } from '../service/blog.service';
import { Public } from '../../auth/decorators/public.decorator';

@Controller('blog')
export class BlogController {
  constructor(private readonly blogService: BlogService) {}

  @Public()
  @Get()
  async getArticles(
    @Query('category') category?: string,
    @Query('q') query?: string,
  ) {
    const cat = category || 'productivity';
    return this.blogService.getArticles(cat, query);
  }

  @Public()
  @Get(':slug')
  async getArticleBySlug(@Param('slug') slug: string) {
    // Return matching article from local general feed categories
    const categories = ['productivity', 'ai', 'startup', 'technology', 'business'];
    for (const cat of categories) {
      const articles = await this.blogService.getArticles(cat);
      const match = articles.find((a) => a.slug === slug);
      if (match) return match;
    }
    // Final check general category list
    const fallback = await this.blogService.getArticles('startup');
    const match = fallback.find((a) => a.slug === slug);
    if (match) return match;
    
    // Return first article if none match slug specifically
    return fallback[0];
  }
}
