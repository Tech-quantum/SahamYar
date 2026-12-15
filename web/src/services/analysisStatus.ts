export function getAnalysisStatusLabel(status: string): string {
  switch (status) {
    case 'AVAILABLE':
      return 'داده موجود است';
    case 'PARTIAL':
      return 'داده جزئی است';
    case 'INSUFFICIENT_DATA':
      return 'داده ناکافی است';
    case 'UNAVAILABLE':
      return 'داده در دسترس نیست';
    case 'NOT_SUPPORTED':
      return 'خارج از دامنه تحلیل';
    default:
      return 'وضعیت نامشخص';
  }
}

export function getRecommendationActionLabel(action: string): string {
  switch (action) {
    case 'BUY': return 'خرید';
    case 'SELL': return 'فروش';
    case 'HOLD': return 'نگهداری';
    case 'WAIT': return 'انتظار';
    case 'INSUFFICIENT_DATA': return 'داده ناکافی';
    default: return 'نامشخص';
  }
}
