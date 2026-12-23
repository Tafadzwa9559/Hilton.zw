export type LessonStatus = 'completed' | 'current' | 'locked';

export interface Lesson {
  id: string;
  number: number;
  title: string;
  module: string;
  duration: string;
  durationSeconds: number;
  videoFileName?: string | null;
  description: string;
  keyTakeaways: string[];
  initialStatus: LessonStatus;
}

export interface Course {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  thumbnailUrl: string;
  thumbnailAlt: string;
  level: string;
  estimatedDuration: string;
  status: 'Published' | 'Draft';
  enrolledCount: number;
  lessons: Lesson[];
}

export interface LearningTopic {
  number: number;
  title: string;
  description: string;
  iconKey:
    | 'globe'
    | 'repeat'
    | 'ruler'
    | 'candlestick'
    | 'trending'
    | 'layers'
    | 'compass'
    | 'shield';
}

export interface StudentProfile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  enrolledCourseId: string;
  enrolledCourseTitle: string;
  joinedDate: string;
  accountStatus: 'Active' | 'Pending';
  bio: string;
}

export type StudentLearningStatus = 'Completed' | 'Learning' | 'Not Started';

export type TelegramAccessStatus = 'Locked' | 'Issued' | 'Joined' | 'Revoked';

export interface AdminStudentRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  joinedDate: string;
  courseTitle: string;
  completedLessons: number;
  totalLessons: number;
  status: StudentLearningStatus;
  telegramStatus: TelegramAccessStatus;
  lastActive: string;
}
