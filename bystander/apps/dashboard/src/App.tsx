import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from './layouts/AppShell';
import DashboardHome from './routes/DashboardHome';
import IncidentsList from './routes/IncidentsList';
import IncidentDetail from './routes/IncidentDetail';
import Members from './routes/Members';
import SettingsRoute from './routes/SettingsRoute';
import Auth from './routes/Auth';
import { ScreenPicker } from './dev/ScreenPicker';

export default function App() {
  return (
    <>
      <Routes>
        <Route path="/auth" element={<Auth />} />
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<DashboardHome />} />
          <Route path="/incidents" element={<IncidentsList />} />
          <Route path="/incidents/:id" element={<IncidentDetail />} />
          <Route path="/members" element={<Members />} />
          <Route path="/settings" element={<SettingsRoute />} />
        </Route>
      </Routes>
      <ScreenPicker />
    </>
  );
}
