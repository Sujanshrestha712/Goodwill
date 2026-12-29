import { Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Services from './pages/Services.jsx';
import YourOrders from './pages/YourOrders.jsx';
import Checkout from './pages/Checkout.jsx';
import About from './pages/About.jsx';
import Contact from './pages/Contact.jsx';
import Track from './pages/Track.jsx';
import Invoice from './pages/Invoice.jsx';
import NotFound from './pages/NotFound.jsx';

import AdminLogin from './pages/admin/AdminLogin.jsx';
import AdminLayout from './pages/admin/AdminLayout.jsx';
import Dashboard from './pages/admin/Dashboard.jsx';
import AdminOrders from './pages/admin/AdminOrders.jsx';
import AdminCancelled from './pages/admin/AdminCancelled.jsx';
import OrderMap from './pages/admin/OrderMap.jsx';
import AdminItems from './pages/admin/AdminItems.jsx';
import Customers from './pages/admin/Customers.jsx';
import AdminInquiries from './pages/admin/AdminInquiries.jsx';
import AdminPaymentQR from './pages/admin/AdminPaymentQR.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';

import DeliveryLogin from './pages/delivery/DeliveryLogin.jsx';
import DeliveryOrders from './pages/delivery/DeliveryOrders.jsx';

import MembershipSignup from './pages/membership/MembershipSignup.jsx';
import MembershipLogin from './pages/membership/MembershipLogin.jsx';
import MembershipDashboard from './pages/membership/MembershipDashboard.jsx';
import ForgotPassword from './pages/membership/ForgotPassword.jsx';

export default function App() {
  return (
    <Routes>
      {/* Public site */}
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/services" element={<Services />} />
        {/* One page, two tabs — both paths resolve to it (see YourOrders.jsx). */}
        <Route path="/cart" element={<YourOrders />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/track" element={<Track />} />
        <Route path="/my-bookings" element={<YourOrders />} />
        <Route path="/invoice/:id" element={<Invoice />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      {/* Admin */}
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute userKey="gw_admin_user">
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="cancelled" element={<AdminCancelled />} />
        <Route path="map" element={<OrderMap />} />
        <Route path="items" element={<AdminItems />} />
        <Route path="customers" element={<Customers />} />
        <Route path="inquiries" element={<AdminInquiries />} />
        <Route path="payment-qr" element={<AdminPaymentQR />} />
      </Route>

      {/* Delivery portal */}
      <Route path="/delivery/login" element={<DeliveryLogin />} />
      <Route
        path="/delivery"
        element={
          <ProtectedRoute tokenKey="gw_delivery_token" userKey="gw_delivery_user" redirect="/delivery/login">
            <DeliveryOrders />
          </ProtectedRoute>
        }
      />

      {/* Membership */}
      <Route path="/membership/signup" element={<MembershipSignup />} />
      <Route path="/membership/login" element={<MembershipLogin />} />
      <Route path="/membership/forgot-password" element={<ForgotPassword />} />
      <Route
        path="/membership/dashboard"
        element={
          <ProtectedRoute tokenKey="gw_member_token" userKey="gw_member_user" redirect="/membership/login">
            <MembershipDashboard />
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}
