import React from 'react';
import { Route, Routes } from 'react-router-dom';

import { ProcurementLayout } from './components/ProcurementLayout';
import FinancePaymentPage from './pages/procurement/FinancePaymentPage';
import OrderCostPage from './pages/procurement/OrderCostPage';
import ProcurementDashboardPage from './pages/procurement/ProcurementDashboardPage';
import PurchaseEntryPage from './pages/procurement/PurchaseEntryPage';
import NotFound from './pages/NotFound/NotFound';

const RoutesComponent = () => {
  return (
    <Routes>
      <Route element={<ProcurementLayout />}>
        <Route index element={<OrderCostPage />} />
        <Route path="purchase" element={<PurchaseEntryPage />} />
        <Route path="finance" element={<FinancePaymentPage />} />
        <Route path="dashboard" element={<ProcurementDashboardPage />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default RoutesComponent;
