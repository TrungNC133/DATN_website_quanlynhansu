import { EmployeeListPage } from '../views/pages/EmployeeListPage';

export const routes = [
  {
    path: '/employees',
    component: EmployeeListPage,
    title: 'Danh sách nhân sự',
  },
  {
    path: '/',
    component: EmployeeListPage,
    title: 'Trang chủ',
  },
];

