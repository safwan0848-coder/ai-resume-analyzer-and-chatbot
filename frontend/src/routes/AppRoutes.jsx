import { Navigate, Route, Routes } from 'react-router-dom';

import AppLayout from '../layouts/AppLayout';
import AuthLayout from '../layouts/AuthLayout';
import Dashboard from '../pages/Dashboard';
import Profile from '../pages/Profile';
import Login from '../pages/auth/Login';
import Register from '../pages/auth/Register';
import ResumeDetail from '../pages/resumes/ResumeDetail';
import ResumeList from '../pages/resumes/ResumeList';
import JobDetail from '../pages/jobs/JobDetail';
import JobList from '../pages/jobs/JobList';
import AnalysisCreate from '../pages/analysis/AnalysisCreate';
import AnalysisDetail from '../pages/analysis/AnalysisDetail';
import AnalysisHistory from '../pages/analysis/AnalysisHistory';
import KnowledgeDocumentDetail from '../pages/knowledge_base/KnowledgeDocumentDetail';
import KnowledgeDocumentList from '../pages/knowledge_base/KnowledgeDocumentList';
import KnowledgeDocumentUpload from '../pages/knowledge_base/KnowledgeDocumentUpload';
import KnowledgeSearch from '../pages/knowledge_base/KnowledgeSearch';
import ProtectedRoute from './ProtectedRoute';
import PublicRoute from './PublicRoute';

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route element={<PublicRoute />}>
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/resumes" element={<ResumeList />} />
          <Route path="/resumes/:id" element={<ResumeDetail />} />
          <Route path="/jobs" element={<JobList />} />
          <Route path="/jobs/:id" element={<JobDetail />} />
          <Route path="/analyses" element={<AnalysisHistory />} />
          <Route path="/analyses/new" element={<AnalysisCreate />} />
          <Route path="/analyses/:id" element={<AnalysisDetail />} />
          <Route path="/knowledge-base" element={<KnowledgeDocumentList />} />
          <Route path="/knowledge-base/upload" element={<KnowledgeDocumentUpload />} />
          <Route path="/knowledge-base/:id" element={<KnowledgeDocumentDetail />} />
          <Route path="/knowledge-search" element={<KnowledgeSearch />} />
          <Route path="/profile" element={<Profile />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
