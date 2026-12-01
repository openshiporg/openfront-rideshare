export const financeQueueQuery = `query FinanceQueue($where: PaymentWhereInput!, $take: Int!, $skip: Int!) {
  financeQueueScope
  payments(where: $where, orderBy: [{ createdAt: desc }, { id: desc }], take: $take, skip: $skip) {
    id status purpose attempts failureMessage amountMinor currencyCode createdAt refundsCount tripCode trip { id confirmationCode }
  }
  paymentsCount(where: $where)
}`
