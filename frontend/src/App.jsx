import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { Footer, Header } from './components/Layout.jsx';
import { NotFoundPage, RequireAuth, Toasts } from './components/ui.jsx';
import { HomePage, ProductDetailPage, ProductsPage } from './pages/Catalog.jsx';
import { CartPage, CheckoutPage, CheckoutResultPage, OrderDetailPage, OrdersPage } from './pages/Shopping.jsx';
import { ForgotPasswordPage, LoginPage, OAuthCallbackPage, RegisterPage, ResetPasswordPage, VerifyEmailPage } from './pages/Auth.jsx';
import { AccountPage } from './pages/Account.jsx';
import { AdminAuditLogs, AdminCoupons, AdminDashboard, AdminLayout, AdminOnly, AdminOrders, AdminProducts, AdminReturns, AdminUsers } from './pages/Admin.jsx';
import { PlaygroundPage } from './pages/Playground.jsx';
import { ReturnDetailPage, ReturnsPage } from './pages/Returns.jsx';
import { AdminFlashSales, FlashSalesPage } from './pages/Flash.jsx';

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <div className="app">
      <ScrollTop />
      <Header />
      <main className="main" id="main">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/oauth/callback" element={<OAuthCallbackPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/playground" element={<PlaygroundPage />} />
          <Route path="/flash-sales" element={<FlashSalesPage />} />
          <Route path="/cart" element={<RequireAuth><CartPage /></RequireAuth>} />
          <Route path="/checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
          <Route path="/checkout/result/:code" element={<RequireAuth><CheckoutResultPage /></RequireAuth>} />
          <Route path="/orders" element={<RequireAuth><OrdersPage /></RequireAuth>} />
          <Route path="/orders/:code" element={<RequireAuth><OrderDetailPage /></RequireAuth>} />
          <Route path="/returns" element={<RequireAuth><ReturnsPage /></RequireAuth>} />
          <Route path="/returns/:code" element={<RequireAuth><ReturnDetailPage /></RequireAuth>} />
          <Route path="/account" element={<RequireAuth><AccountPage /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth><AdminLayout /></RequireAuth>}>
            <Route index element={<AdminDashboard />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="returns" element={<AdminReturns />} />
            <Route path="flash-sales" element={<AdminFlashSales />} />
            <Route path="coupons" element={<AdminOnly><AdminCoupons /></AdminOnly>} />
            <Route path="users" element={<AdminOnly><AdminUsers /></AdminOnly>} />
            <Route path="audit-logs" element={<AdminOnly><AdminAuditLogs /></AdminOnly>} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <Footer />
      <Toasts />
    </div>
  );
}
