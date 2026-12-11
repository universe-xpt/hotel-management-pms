import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

export interface FolioPaymentStreamEvent {
  tenantId: string;
  propertyId: string;
  folioId: string;
  paymentId: string;
  amount: number;
  method: string;
  reference?: string;
  balanceDue: number;
  payerName?: string;
  timestamp: string;
}

@Injectable()
export class PaymentEventsService {
  readonly paymentEvents$ = new Subject<FolioPaymentStreamEvent>();

  emitPayment(event: FolioPaymentStreamEvent) {
    this.paymentEvents$.next(event);
  }
}
