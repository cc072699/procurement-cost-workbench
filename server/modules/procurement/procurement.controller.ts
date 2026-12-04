import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { NeedLogin } from '@lark-apaas/fullstack-nestjs-core';
import {
  paymentUpdateSchema,
  purchaseSubmissionSchema,
} from '@shared/procurement.interface';
import { ProcurementService } from './procurement.service';

@Controller('api/procurement')
@NeedLogin()
export class ProcurementController {
  constructor(private readonly procurement: ProcurementService) {}

  @Get('health')
  health() {
    return this.procurement.health();
  }

  @Get('dashboard')
  dashboard() {
    return this.procurement.dashboard();
  }

  @Get('orders')
  listOrders(@Query('query') query = '', @Query('limit') limit = '30') {
    return this.procurement.listOrders(query, this.limit(limit, 30));
  }

  @Get('orders/:orderNo')
  getOrder(@Param('orderNo') orderNo: string) {
    return this.procurement.getOrder(orderNo);
  }

  @Get('materials')
  searchMaterials(
    @Query('query') query = '',
    @Query('limit') limit = '40',
  ) {
    return this.procurement.searchMaterials(query, this.limit(limit, 40));
  }

  @Post('purchases')
  submitPurchase(@Body() body: unknown) {
    const parsed = purchaseSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? '采购登记数据格式有误',
      );
    }
    return this.procurement.submitPurchase(parsed.data);
  }

  @Get('documents')
  listDocuments(
    @Query('query') query = '',
    @Query('limit') limit = '60',
  ) {
    return this.procurement.listDocuments(query, this.limit(limit, 60));
  }

  @Get('documents/:recordId')
  getDocument(@Param('recordId') recordId: string) {
    return this.procurement.getDocument(recordId);
  }

  @Patch('documents/:recordId/payment')
  updatePayment(
    @Param('recordId') recordId: string,
    @Body() body: unknown,
  ) {
    const parsed = paymentUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? '财务实付数据格式有误',
      );
    }
    return this.procurement.updatePayment(recordId, parsed.data);
  }

  private limit(value: string, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
  }
}
