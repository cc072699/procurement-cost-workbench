import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { axiosForBackend } from '@lark-apaas/client-toolkit/utils/getAxiosForBackend';
import { capabilityClient, logger } from '@lark-apaas/client-toolkit';
import { uploadFile } from '@/components/business-ui/api/files/service';
import type {
  DashboardSummary,
  FinanceDocument,
  FinanceDocumentDetail,
  HealthResult,
  MaterialSearchItem,
  OrderDetail,
  OrderListItem,
  PaymentUpdate,
  PurchaseResult,
  PurchaseSubmission,
  PurchaseSubmissionOutcome,
} from '@shared/procurement.interface';

const PURCHASE_HEADER_CAPABILITY = 'procurement_header';

const request = async <T>(options: {
  url: string;
  method: 'GET' | 'POST' | 'PATCH';
  params?: Record<string, string | number>;
  data?: unknown;
}): Promise<T> => {
  const response = await axiosForBackend(options);
  return response.data as T;
};

export const useProcurementHealth = () =>
  useQuery({
    queryKey: ['procurement-health'],
    queryFn: () => request<HealthResult>({ url: '/api/procurement/health', method: 'GET' }),
    retry: 1,
    staleTime: 30_000,
  });

export const useOrders = (query: string) =>
  useQuery({
    queryKey: ['procurement-orders', query],
    queryFn: () =>
      request<OrderListItem[]>({
        url: '/api/procurement/orders',
        method: 'GET',
        params: { query, limit: 30 },
      }),
    staleTime: 60_000,
  });

export const useDashboard = () =>
  useQuery({
    queryKey: ['procurement-dashboard'],
    queryFn: () =>
      request<DashboardSummary>({
        url: '/api/procurement/dashboard',
        method: 'GET',
      }),
    staleTime: 30_000,
  });

export const useOrder = (orderNo: string) =>
  useQuery({
    queryKey: ['procurement-order', orderNo],
    queryFn: () =>
      request<OrderDetail>({
        url: `/api/procurement/orders/${encodeURIComponent(orderNo)}`,
        method: 'GET',
      }),
    staleTime: 60_000,
    enabled: Boolean(orderNo),
  });

export const useMaterials = (query: string, enabled = true) =>
  useQuery({
    queryKey: ['procurement-materials', query],
    queryFn: () =>
      request<MaterialSearchItem[]>({
        url: '/api/procurement/materials',
        method: 'GET',
        params: { query, limit: 50 },
      }),
    staleTime: 60_000,
    enabled,
  });

export const useDocuments = (query: string, limit = 60) =>
  useQuery({
    queryKey: ['procurement-documents', query, limit],
    queryFn: () =>
      request<FinanceDocument[]>({
        url: '/api/procurement/documents',
        method: 'GET',
        params: { query, limit },
      }),
    staleTime: 30_000,
  });

export const useDocument = (recordId: string) =>
  useQuery({
    queryKey: ['procurement-document', recordId],
    queryFn: () =>
      request<FinanceDocumentDetail>({
        url: `/api/procurement/documents/${encodeURIComponent(recordId)}`,
        method: 'GET',
      }),
    staleTime: 30_000,
    enabled: Boolean(recordId),
  });

function attachmentErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return '采购单附件上传失败';
}

export async function uploadPurchaseReceipt(
  documentId: string,
  receiptFile: File,
): Promise<void> {
  const executor = capabilityClient.load(PURCHASE_HEADER_CAPABILITY);
  try {
    const uploaded = await uploadFile(receiptFile);
    const updateResult = await executor.call<{
      records?: Array<{ id?: string }>;
    }>('batchUpdateRecords', {
      records: [
        {
          id: documentId,
          record: {
            采购凭证: [uploaded.url],
          },
        },
      ],
    });
    if (!updateResult.records?.some((record) => record.id === documentId)) {
      throw new Error('附件写入未返回采购单记录，请重试');
    }
  } catch (error: unknown) {
    logger.error('采购单附件上传失败', error);
    throw new Error(attachmentErrorMessage(error));
  }
}

export const useSubmitPurchase = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      submission,
      receiptFile,
    }: {
      submission: PurchaseSubmission;
      receiptFile: File | null;
    }): Promise<PurchaseSubmissionOutcome> => {
      const purchase = await request<PurchaseResult>({
        url: '/api/procurement/purchases',
        method: 'POST',
        data: submission,
      });
      if (!receiptFile) {
        return {
          purchase,
          receiptAttached: false,
          attachmentError: '',
        };
      }
      try {
        await uploadPurchaseReceipt(purchase.documentId, receiptFile);
        return {
          purchase,
          receiptAttached: true,
          attachmentError: '',
        };
      } catch (error: unknown) {
        return {
          purchase,
          receiptAttached: false,
          attachmentError: attachmentErrorMessage(error),
        };
      }
    },
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['procurement-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['procurement-order'] });
      void queryClient.invalidateQueries({ queryKey: ['procurement-documents'] });
      void queryClient.invalidateQueries({ queryKey: ['procurement-dashboard'] });
    },
  });
};

export const useUpdatePayment = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ recordId, payment }: { recordId: string; payment: PaymentUpdate }) =>
      request<FinanceDocument>({
        url: `/api/procurement/documents/${encodeURIComponent(recordId)}/payment`,
        method: 'PATCH',
        data: payment,
      }),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['procurement-documents'] });
      void queryClient.invalidateQueries({ queryKey: ['procurement-document'] });
      void queryClient.invalidateQueries({ queryKey: ['procurement-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['procurement-dashboard'] });
    },
  });
};
