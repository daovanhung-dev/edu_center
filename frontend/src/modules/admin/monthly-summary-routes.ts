export const monthlySummaryPaths = {
  root: '/admin/monthly-summary',
  classes: '/admin/monthly-summary/learning/classes',
  students: '/admin/monthly-summary/learning/students',
  accountingOverview: '/admin/monthly-summary/finance/overview',
  tuition: '/admin/monthly-summary/finance/tuition',
  staffPay: '/admin/monthly-summary/finance/staff-pay',
  cashFlow: '/admin/monthly-summary/finance/cash-flow',
} as const

export const monthlySummaryScreens = [
  { path: monthlySummaryPaths.classes, label: 'Theo lớp', group: 'Học tập', icon: 'classes' },
  { path: monthlySummaryPaths.students, label: 'Theo học sinh', group: 'Học tập', icon: 'students' },
  { path: monthlySummaryPaths.accountingOverview, label: 'Tổng quan kế toán', group: 'Tài chính', icon: 'results' },
  { path: monthlySummaryPaths.tuition, label: 'Học phí', group: 'Tài chính', icon: 'results' },
  { path: monthlySummaryPaths.staffPay, label: 'Lương', group: 'Tài chính', icon: 'staff' },
  { path: monthlySummaryPaths.cashFlow, label: 'Thu chi khác', group: 'Tài chính', icon: 'results' },
] as const
