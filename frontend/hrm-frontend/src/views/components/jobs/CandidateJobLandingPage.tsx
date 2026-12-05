import React, { useState, useMemo, useRef } from 'react';
import { JobPosting, JobApplicationForm } from '../../../types/job.types';
import { JobModel } from '../../../models/job.model';
import { SettingsModel, getCompanyInitials, usePublicSettings } from '../../../models/settings.model';
import {
  MapPin,
  Clock,
  Users,
  Calendar,
  UploadCloud,
  CheckCircle2,
  FileText,
  Send,
  Sparkles,
  ShieldCheck,
  Terminal,
  Calculator,
  Megaphone,
  Palette,
  HeartHandshake,
  Check,
  DollarSign
} from 'lucide-react';

interface CandidateJobLandingPageProps {
  job: JobPosting;
  onApplicationSubmitted?: () => void;
}

export const CandidateJobLandingPage: React.FC<CandidateJobLandingPageProps> = ({
  job,
  onApplicationSubmitted
}) => {
  const publicSettings = usePublicSettings();
  const brandLogoSrc = SettingsModel.resolveLogoSrc(publicSettings.logo_url);
  const brandInitials = getCompanyInitials(publicSettings.company_name, publicSettings.company_short_name);
  const [formData, setFormData] = useState<JobApplicationForm>({
    fullName: '',
    email: '',
    phone: '',
    portfolioUrl: '',
    cvFile: null,
    cvFileName: '',
    cvPreviewUrl: null,
    coverLetter: ''
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Dynamic Theme Generator theo từng phòng ban (Phong cách Light Theme đồng bộ toàn hệ thống)
  const theme = useMemo(() => {
    const dept = (job.department || '').toLowerCase();

    if (dept.includes('it') || dept.includes('developer') || dept.includes('kỹ thuật')) {
      return {
        key: 'tech',
        name: 'Công nghệ & Kỹ thuật',
        badge: '⚡ TECH & ENGINEERING',
        icon: Terminal,
        pageBg: 'from-[#f0f9ff] via-[#e0f2fe]/40 to-[#f8fafc]',
        cardBg: 'bg-white border-sky-200/90 shadow-sm',
        chipBg: 'bg-sky-50 text-sky-700 border-sky-300',
        highlightText: 'text-[#0284c7]',
        buttonGradient: 'bg-gradient-to-r from-[#0284c7] to-[#0369a1] hover:from-[#0369a1] hover:to-[#075985] text-white',
        tagPills: ['Terminal / Git', 'Clean Architecture', 'CI/CD Pipeline', 'Modern Tech Stack'],
        quote: 'Gia nhập đội ngũ kỹ sư kiến tạo hệ sinh thái công nghệ AI & Cloud dẫn đầu.'
      };
    }

    if (dept.includes('kế toán') || dept.includes('tài chính') || dept.includes('kinh doanh')) {
      return {
        key: 'finance',
        name: 'Tài chính & Kế toán',
        badge: '⚖️ FINANCE & ACCOUNTING',
        icon: Calculator,
        pageBg: 'from-[#f0fdf4] via-[#ecfdf5]/40 to-[#f8fafc]',
        cardBg: 'bg-white border-emerald-200/90 shadow-sm',
        chipBg: 'bg-emerald-50 text-emerald-800 border-emerald-300',
        highlightText: 'text-emerald-600',
        buttonGradient: 'bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white',
        tagPills: ['Chuẩn mực VAS/IFRS', 'Kiểm soát dòng tiền', 'Phần mềm MISA / SAP', 'Bảo mật tài chính'],
        quote: 'Môi trường làm việc chuẩn mực, minh bạch với đãi ngộ bền vững và lâu dài.'
      };
    }

    if (dept.includes('marketing') || dept.includes('koc') || dept.includes('truyền thông')) {
      return {
        key: 'marketing',
        name: 'Truyền thông & Sáng tạo',
        badge: '🚀 GROWTH & CREATIVE MARKETING',
        icon: Megaphone,
        pageBg: 'from-[#fff1f2] via-[#ffe4e6]/40 to-[#f8fafc]',
        cardBg: 'bg-white border-rose-200/90 shadow-sm',
        chipBg: 'bg-rose-50 text-rose-800 border-rose-300',
        highlightText: 'text-rose-600',
        buttonGradient: 'bg-gradient-to-r from-rose-500 via-pink-500 to-orange-500 hover:opacity-95 text-white',
        tagPills: ['Viral Campaigns', 'Social Media / TikTok', 'Brand Awareness', 'Performance Ads'],
        quote: 'Không gian sáng tạo tự do, lan tỏa cảm hứng và bứt phá mọi giới hạn truyền thông.'
      };
    }

    if (dept.includes('design') || dept.includes('thiết kế')) {
      return {
        key: 'design',
        name: 'Thiết kế & Nghệ thuật',
        badge: '🎨 CREATIVE UI/UX & DESIGN',
        icon: Palette,
        pageBg: 'from-[#faf5ff] via-[#f3e8ff]/40 to-[#f8fafc]',
        cardBg: 'bg-white border-purple-200/90 shadow-sm',
        chipBg: 'bg-purple-50 text-purple-800 border-purple-300',
        highlightText: 'text-purple-600',
        buttonGradient: 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:opacity-95 text-white',
        tagPills: ['Figma System', 'Human-Centered UI/UX', 'Visual Branding', 'Motion Graphics'],
        quote: 'Biến những ý tưởng phức tạp thành tác phẩm giao diện tinh tế và đầy cảm xúc.'
      };
    }

    // Default HR / Tổng giám đốc / Khác
    return {
      key: 'hr',
      name: 'Nhân sự & Văn hóa',
      badge: '🤝 PEOPLE & CULTURE',
      icon: HeartHandshake,
      pageBg: 'from-[#f0fdfa] via-[#ccfbf1]/40 to-[#f8fafc]',
      cardBg: 'bg-white border-teal-200/90 shadow-sm',
      chipBg: 'bg-teal-50 text-teal-800 border-teal-300',
      highlightText: 'text-teal-600',
      buttonGradient: 'bg-gradient-to-r from-teal-600 to-emerald-600 hover:opacity-95 text-white',
      tagPills: ['Talent Development', 'Văn hóa sẻ chia', 'Chế độ đãi ngộ vượt trội', 'Môi trường hạnh phúc'],
      quote: 'Con người là tài sản quý giá nhất - đồng hành cùng bạn trên nấc thang sự nghiệp.'
    };
  }, [job.department]);

  const DeptIcon = theme.icon;

  const ALLOWED_CV_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg', '.webp'];

  // Xử lý upload file CV / ảnh
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.includes('.')
      ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
      : '';
    if (!ALLOWED_CV_EXTENSIONS.includes(ext)) {
      setErrorMessage(
        'Định dạng tệp không được hỗ trợ. Chỉ chấp nhận tệp PDF hoặc ảnh (PNG, JPG, JPEG, WEBP).'
      );
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMessage('Kích thước tệp CV không được vượt quá 5MB.');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    setErrorMessage('');
    const isImage = file.type.startsWith('image/');
    let previewUrl: string | null = null;
    if (isImage) {
      previewUrl = URL.createObjectURL(file);
    }

    setFormData((prev) => ({
      ...prev,
      cvFile: file,
      cvFileName: file.name,
      cvPreviewUrl: previewUrl
    }));
  };

  const handleRemoveFile = () => {
    if (formData.cvPreviewUrl) {
      URL.revokeObjectURL(formData.cvPreviewUrl);
    }
    setFormData((prev) => ({
      ...prev,
      cvFile: null,
      cvFileName: '',
      cvPreviewUrl: null
    }));
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.fullName.trim() || !formData.email.trim() || !formData.phone.trim()) {
      setErrorMessage('Vui lòng điền đầy đủ Họ tên, Email và Số điện thoại');
      return;
    }

    if (!formData.cvFile && !formData.cvFileName) {
      setErrorMessage('Vui lòng tải lên tệp CV hoặc ảnh hồ sơ của bạn');
      return;
    }

    setSubmitting(true);
    setErrorMessage('');

    try {
      await JobModel.submitApplication(job.slug, formData, job);
      setSubmitted(true);
      if (onApplicationSubmitted) {
        onApplicationSubmitted();
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Có lỗi xảy ra khi nộp hồ sơ. Vui lòng thử lại!');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`min-h-screen bg-gradient-to-b ${theme.pageBg} text-slate-800 flex flex-col font-sans transition-colors duration-500`}>
      {/* Top Navbar dành riêng cho Ứng viên (Khách hàng) - Độc lập hoàn toàn với trang Quản trị */}
      <header className="sticky top-0 z-40 bg-[#132968] text-white px-4 sm:px-8 py-3.5 flex items-center justify-between shadow-md">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2.5">
            {brandLogoSrc ? (
              <img
                src={brandLogoSrc}
                alt={publicSettings.company_name}
                className="w-9 h-9 rounded-lg object-contain bg-white/95 p-1 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-white/15 border border-white/25 text-white font-extrabold text-xs flex items-center justify-center shrink-0">
                {brandInitials}
              </div>
            )}
            <div>
              <span className="font-extrabold text-white text-base tracking-wide block">
                {publicSettings.company_short_name || publicSettings.company_name} CAREERS
              </span>
              <span className="text-[11px] text-slate-300 block -mt-0.5">
                {publicSettings.tagline || 'Cổng Tuyển Dụng Doanh Nghiệp & Tiếp Nhận Hồ Sơ'}
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Department Theme Tag */}
        <div className="flex items-center space-x-2">
          <span className={`hidden sm:inline-flex items-center space-x-1.5 text-xs font-bold px-3 py-1 rounded-full border ${theme.chipBg}`}>
            <DeptIcon className="w-3.5 h-3.5" />
            <span>{theme.badge}</span>
          </span>
          <span className="text-xs text-emerald-400 flex items-center space-x-1 bg-emerald-950/80 px-2.5 py-1 rounded-full border border-emerald-700 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            <span>Đang nhận CV</span>
          </span>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 space-y-8">
        {/* Hero Section */}
        <div className={`relative overflow-hidden rounded-3xl p-6 sm:p-10 border ${theme.cardBg} shadow-sm`}>
          <div className="relative z-10 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1 rounded-md text-xs font-bold uppercase tracking-wider border ${theme.chipBg} flex items-center space-x-1.5`}>
                <DeptIcon className="w-3.5 h-3.5" />
                <span>{job.department}</span>
              </span>
              <span className="px-3 py-1 rounded-md text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                {job.employmentType}
              </span>
              <span className="px-3 py-1 rounded-md text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 flex items-center space-x-1">
                <DollarSign className="w-3.5 h-3.5" />
                <span>{job.salaryRange}</span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-tight">
              {job.title}
            </h1>

            <p className="text-sm sm:text-base text-slate-600 italic max-w-3xl">
              "{theme.quote}"
            </p>

            {/* Quick Metrics Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-slate-100 text-xs">
              <div className="flex items-center space-x-2 text-slate-600">
                <MapPin className={`w-4 h-4 ${theme.highlightText}`} />
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Địa điểm</div>
                  <div className="font-semibold text-slate-800">{job.location || 'Toàn quốc'}</div>
                </div>
              </div>

              <div className="flex items-center space-x-2 text-slate-600">
                <Users className={`w-4 h-4 ${theme.highlightText}`} />
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Chỉ tiêu</div>
                  <div className="font-semibold text-slate-800">{job.headcount} nhân sự</div>
                </div>
              </div>

              <div className="flex items-center space-x-2 text-slate-600">
                <Calendar className={`w-4 h-4 ${theme.highlightText}`} />
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Hạn nộp hồ sơ</div>
                  <div className="font-semibold text-slate-800">{job.deadline}</div>
                </div>
              </div>

              <div className="flex items-center space-x-2 text-slate-600">
                <Clock className={`w-4 h-4 ${theme.highlightText}`} />
                <div>
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">Hồ sơ đã nộp</div>
                  <div className="font-semibold text-emerald-600">{job.applicantCount} ứng viên</div>
                </div>
              </div>
            </div>

            {/* Department Feature Pills */}
            <div className="flex flex-wrap gap-2 pt-2">
              {theme.tagPills.map((pill, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-md text-[11px] bg-slate-100 text-slate-700 border border-slate-200 flex items-center space-x-1 font-medium"
                >
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>{pill}</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* 2-Columns Body: Job Details (Left) & Application Form (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: JOB DETAILS (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Mô tả công việc */}
            <div className="rounded-2xl p-6 bg-white border border-slate-200/90 shadow-sm space-y-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center space-x-2">
                <FileText className={`w-5 h-5 ${theme.highlightText}`} />
                <span>Mô Tả Công Việc</span>
              </h2>
              <div className="text-slate-700 text-sm whitespace-pre-line leading-relaxed pl-1 space-y-2">
                {job.description || 'Chưa có mô tả chi tiết cho vị trí này.'}
              </div>
            </div>

            {/* Yêu cầu công việc */}
            <div className="rounded-2xl p-6 bg-white border border-slate-200/90 shadow-sm space-y-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center space-x-2">
                <ShieldCheck className={`w-5 h-5 ${theme.highlightText}`} />
                <span>Yêu Cầu Tuyển Dụng</span>
              </h2>
              <div className="text-slate-700 text-sm whitespace-pre-line leading-relaxed pl-1 space-y-2">
                {job.requirements || 'Yêu cầu tinh thần trách nhiệm, chủ động và ham học hỏi.'}
              </div>
            </div>

            {/* Quyền lợi & Chế độ đãi ngộ */}
            <div className="rounded-2xl p-6 bg-white border border-slate-200/90 shadow-sm space-y-3">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center space-x-2">
                <Sparkles className={`w-5 h-5 ${theme.highlightText}`} />
                <span>Quyền Lợi & Đãi Ngộ</span>
              </h2>
              <div className="text-slate-700 text-sm whitespace-pre-line leading-relaxed pl-1 space-y-2">
                {job.benefits || 'Đãi ngộ cạnh tranh theo năng lực, bảo hiểm đầy đủ và môi trường thăng tiến.'}
              </div>
            </div>

            {/* Quy trình ứng tuyển */}
            <div className="rounded-2xl p-5 bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
              <span className="font-bold text-slate-800 block uppercase tracking-wider text-[11px]">
                Quy trình ứng tuyển tiêu chuẩn
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-slate-700">
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
                  <span className="font-bold text-slate-900 block">1. Nộp hồ sơ & CV</span>
                  <span className="text-[11px] text-slate-500">Tiếp nhận hồ sơ trực tuyến</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
                  <span className="font-bold text-slate-900 block">2. HR Liên hệ</span>
                  <span className="text-[11px] text-slate-500">Phản hồi kết quả trong 24-48h</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs">
                  <span className="font-bold text-slate-900 block">3. Phỏng vấn & Offer</span>
                  <span className="text-[11px] text-slate-500">Chào đón nhân tài gia nhập</span>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: APPLICATION FORM (5 cols) */}
          <div className="lg:col-span-5 sticky top-20">
            <div className="rounded-3xl p-6 sm:p-7 bg-white border border-slate-200 shadow-md relative overflow-hidden">
              {/* Form Header */}
              <div className="mb-5 space-y-1">
                <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-widest flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span>Ứng Tuyển Trực Tuyến</span>
                </span>
                <h3 className="text-xl font-extrabold text-slate-900">Nộp Hồ Sơ Của Bạn</h3>
                <p className="text-xs text-slate-500">
                  Hồ sơ của bạn sẽ được chuyển trực tiếp đến bộ phận nhân sự phụ trách vị trí này.
                </p>
              </div>

              {submitted ? (
                /* Thành công View: CHỈ hiện thông báo gửi thành công, không hiện bất kỳ điểm số hay phân tích nào */
                <div className="py-8 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto shadow-xs">
                    <CheckCircle2 className="w-9 h-9" />
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-lg font-bold text-slate-900">Nộp hồ sơ thành công!</h4>
                    <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                      Cảm ơn bạn <strong className="text-slate-900">{formData.fullName}</strong> đã quan tâm và ứng tuyển vào vị trí <strong className="text-sky-700">{job.title}</strong>. Bộ phận nhân sự đã tiếp nhận hồ sơ và sẽ liên hệ lại với bạn trong thời gian sớm nhất!
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setFormData({
                        fullName: '',
                        email: '',
                        phone: '',
                        portfolioUrl: '',
                        cvFile: null,
                        cvFileName: '',
                        cvPreviewUrl: null,
                        coverLetter: ''
                      });
                    }}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                  >
                    Gửi thêm hồ sơ khác
                  </button>
                </div>
              ) : (
                /* Form Fields */
                <form onSubmit={handleSubmitApplication} className="space-y-4">
                  {errorMessage && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                      {errorMessage}
                    </div>
                  )}

                  {/* Họ tên */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Họ và tên <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ví dụ: Nguyễn Văn An"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] transition-colors"
                    />
                  </div>

                  {/* Email & Số điện thoại */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Email <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="email@example.com"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] transition-colors"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-slate-700">
                        Số điện thoại <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="0912 345 678"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] transition-colors"
                      />
                    </div>
                  </div>

                  {/* Portfolio / LinkedIn / GitHub */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Link Portfolio / GitHub / LinkedIn (nếu có)
                    </label>
                    <input
                      type="url"
                      placeholder="https://github.com/username hoặc link portfolio"
                      value={formData.portfolioUrl}
                      onChange={(e) => setFormData({ ...formData, portfolioUrl: e.target.value })}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] transition-colors"
                    />
                  </div>

                  {/* CV Upload (PDF hoặc Ảnh) */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Đính kèm CV / Hồ sơ (File PDF hoặc Ảnh) <span className="text-rose-500">*</span>
                    </label>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />

                    {formData.cvFileName ? (
                      /* Đã chọn file preview */
                      <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between">
                        <div className="flex items-center space-x-2.5 min-w-0">
                          {formData.cvPreviewUrl ? (
                            <img
                              src={formData.cvPreviewUrl}
                              alt="Preview"
                              className="w-10 h-10 object-cover rounded-md border border-sky-200"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-md bg-sky-100 border border-sky-300 text-sky-700 flex items-center justify-center">
                              <FileText className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-slate-900 truncate block">
                              {formData.cvFileName}
                            </span>
                            <span className="text-[10px] text-emerald-600 flex items-center space-x-1 font-medium">
                              <Check className="w-3 h-3" />
                              <span>Sẵn sàng nộp</span>
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleRemoveFile}
                          className="text-xs text-rose-600 hover:text-rose-700 font-semibold px-2.5 py-1 rounded bg-rose-50 border border-rose-200 transition-colors"
                        >
                          Xóa
                        </button>
                      </div>
                    ) : (
                      /* Khu vực Drag & Drop */
                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="border-2 border-dashed border-slate-300 hover:border-[#0284c7] rounded-2xl p-4 text-center cursor-pointer transition-colors bg-slate-50/70 hover:bg-sky-50/40 group"
                      >
                        <UploadCloud className="w-8 h-8 mx-auto text-slate-400 group-hover:text-[#0284c7] transition-colors mb-1.5" />
                        <span className="text-xs font-semibold text-slate-700 block">
                          Nhấn để chọn tệp hoặc kéo thả CV vào đây
                        </span>
                        <span className="text-[11px] text-slate-500 block mt-0.5">
                          Hỗ trợ: PDF, PNG, JPG, JPEG, WEBP (Tối đa 10MB)
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Lời nhắn / Giới thiệu bản thân */}
                  <div className="space-y-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Ghi chú / Đôi lời giới thiệu về bạn
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Mục tiêu nghề nghiệp, thế mạnh nổi bật hoặc lời chào..."
                      value={formData.coverLetter}
                      onChange={(e) => setFormData({ ...formData, coverLetter: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none focus:border-[#0284c7] focus:ring-1 focus:ring-[#0284c7] transition-colors resize-none"
                    />
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={submitting}
                    className={`w-full py-3 px-4 rounded-xl font-bold text-sm shadow-sm transition-all active:scale-[0.98] flex items-center justify-center space-x-2 cursor-pointer ${
                      submitting ? 'opacity-70 cursor-not-allowed bg-slate-400 text-white' : theme.buttonGradient
                    }`}
                  >
                    {submitting ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Đang tải lên hồ sơ...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        <span>Nộp Hồ Sơ Ứng Tuyển Ngay</span>
                      </>
                    )}
                  </button>

                  <p className="text-[10px] text-slate-400 text-center">
                    Bằng việc nộp hồ sơ, bạn đồng ý để bộ phận nhân sự xử lý dữ liệu phục vụ tuyển dụng.
                  </p>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>
            © {new Date().getFullYear()} {publicSettings.company_name}
            {publicSettings.tagline ? ` - ${publicSettings.tagline}` : ''}
          </span>
          <div className="flex items-center space-x-4 text-slate-500 text-xs">
            <span>Bảo mật thông tin ứng viên</span>
            <span>•</span>
            <span>Quy chế tuyển dụng</span>
          </div>
        </div>
      </footer>
    </div>
  );
};