import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { AuthRequest, Public } from '../auth/auth.guard';
import { StoriesService, StoryImageUpload } from './stories.service';

@Controller()
export class StoriesController {
  constructor(private readonly stories: StoriesService) {}

  @Get('stories/client/all')
  @Public()
  clientAll() {
    return this.stories.publicAll();
  }

  @Get('stories/client/group/:name')
  activeByGroup(@Param('name') name: string) {
    return this.stories.activeByGroup(name);
  }

  @Get('stories/client')
  clientList(
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.stories.publicList(request.principal, query);
  }

  @Get('stories/management/all')
  managementAll(@Req() request: AuthRequest) {
    return this.stories.managementAll(request.principal);
  }

  @Get('stories/management/slides/:slideId')
  managementSlide(
    @Param('slideId', ParseUUIDPipe) slideId: string,
    @Req() request: AuthRequest,
  ) {
    return this.stories.getManagementSlide(request.principal, slideId);
  }

  @Get('stories/management/:storyId/slides')
  managementSlides(
    @Param('storyId', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    return this.stories.managementSlides(request.principal, id);
  }

  @Get('stories/management/:storyId/sliders')
  managementPagedSlides(
    @Param('storyId', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.stories.managementPagedSlides(request.principal, id, query);
  }

  @Get('stories/management')
  managementList(
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.stories.managementList(request.principal, query);
  }

  @Get('stories')
  compatibilityList(
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.stories.compatibilityList(request.principal, undefined, query);
  }

  @Get('stories/:id')
  getStory(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.stories.compatibilityList(request.principal, id, query);
  }

  @Post('stories')
  createStory(@Body() body: unknown, @Req() request: AuthRequest) {
    return this.stories.createStory(request.principal, body);
  }

  @Patch('stories/:id')
  updateStory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    return this.stories.updateStory(request.principal, id, body);
  }

  @Delete('stories/:id')
  deleteStory(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.stories.deleteStory(request.principal, id);
  }

  @Get('stories/:id/slides')
  slides(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Query() query: Record<string, string | undefined>,
  ) {
    return this.stories.pagedSlides(request.principal, id, undefined, query);
  }

  @Post('stories/:id/slides')
  createSlide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    return this.stories.createSlide(request.principal, id, body);
  }

  @Get('stories/:id/slides/:slideId')
  getSlide(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('slideId', ParseUUIDPipe) slideId: string,
    @Req() request: AuthRequest,
  ) {
    return this.stories.pagedSlides(request.principal, id, slideId, {});
  }

  @Patch('stories/:id/slides/:slideId')
  updateSlide(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('slideId', ParseUUIDPipe) slideId: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    return this.stories.updateSlide(request.principal, id, slideId, body);
  }

  @Delete('stories/:id/slides/:slideId')
  deleteSlide(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('slideId', ParseUUIDPipe) slideId: string,
    @Req() request: AuthRequest,
  ) {
    return this.stories.deleteSlide(request.principal, id, slideId);
  }

  @Post('assets/stories')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }),
  )
  uploadImage(@UploadedFile() file: StoryImageUpload, @Req() request: AuthRequest) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.stories.upload(request.principal, file);
  }

  @Get('assets/stories/:id')
  async downloadImage(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    void request;
    const result = await this.stories.download(id);
    response.setHeader('Content-Type', result.contentType);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    result.body.on('error', (error) => response.destroy(error));
    result.body.pipe(response);
  }
}

@Controller('stories')
export class StoriesClientController {
  constructor(private readonly stories: StoriesService) {}

  @Get('management/:storyId/slides/:slideId')
  managementSlideByStory(
    @Param('storyId', ParseUUIDPipe) storyId: string,
    @Param('slideId', ParseUUIDPipe) slideId: string,
    @Req() request: AuthRequest,
  ) {
    return this.stories.managementSlideForStory(request.principal, storyId, slideId);
  }
}
