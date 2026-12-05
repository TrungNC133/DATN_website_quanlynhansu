export type JobPostingStatus = 'Draft' | 'Active';

export interface JobPosting {
  id: number;
  slug: string;
  title: string;
  department: string;
  employmentType: string;
  location: string;
  salaryRange: string;
  headcount: number;
  deadline: string;
  applicantCount: number;
  hrInCharge: string;
  description: string;
  requirements: string;
  benefits: string;
  mustHave: string[];
  niceToHave: string[];
  minExperienceYears: number;
  status: JobPostingStatus;
}

export interface JobApplicationForm {
  fullName: string;
  email: string;
  phone: string;
  portfolioUrl?: string;
  cvFile?: File | null;
  cvFileName?: string;
  cvPreviewUrl?: string | null;
  coverLetter?: string;
}

export interface JobFilterCriteria {
  searchTerm: string;
  department: string;
  status: string;
}
