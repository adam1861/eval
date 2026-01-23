import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { Button } from "../components/Button";
import { Card } from "../components/Card";

export function DocumentationPage() {
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState<string>("intro");

  const sections = [
    { id: "intro", title: "Introduction" },
    { id: "getting-started", title: "Getting Started" },
    { id: "roles", title: "User Roles & Dashboards" },
    { id: "features", title: "Core Features" },
    { id: "advanced", title: "Advanced Usage" },
    { id: "troubleshooting", title: "Troubleshooting & FAQs" },
  ];

  return (
    <div className="min-h-screen" style={{ background: "var(--surface-page-bg)" }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="text-center mb-10">
          <p className="text-xs uppercase tracking-[0.2em] text-[#94A3B8] mb-4">Documentation</p>
          <h1 className="text-4xl sm:text-5xl font-bold text-[#0F172A] mb-4">
            EFAIX <span className="text-[#1865c1]">User Guide</span>
          </h1>
          <p className="text-[#475569] leading-relaxed max-w-3xl mx-auto">
            Complete documentation for educators, administrators, and students
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-8 border-b border-[#E2E8F0]">
          <div className="flex flex-wrap gap-2 -mb-px">
            {sections.map((section) => (
              <button
                key={section.id}
                onClick={() => setActiveSection(section.id)}
                className={`px-4 py-2 text-sm font-medium transition-colors ${
                  activeSection === section.id
                    ? "border-b-2 border-[#1865c1] text-[#1865c1]"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {section.title}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Table of Contents - Sidebar */}
          <div className="lg:col-span-1">
            <Card className="sticky top-8">
              <h3 className="text-sm font-semibold text-[#0F172A] mb-4 uppercase tracking-wider">
                On This Page
              </h3>
              <nav className="space-y-2">
                {activeSection === "intro" && (
                  <>
                    <a href="#what-is-efaix" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      What is EFAIX?
                    </a>
                    <a href="#who-for" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Who is EFAIX For?
                    </a>
                    <a href="#products" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Products Overview
                    </a>
                    <a href="#plans" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Subscription Plans
                    </a>
                  </>
                )}
                {activeSection === "getting-started" && (
                  <>
                    <a href="#account-creation" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Account Creation
                    </a>
                    <a href="#login" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Logging In
                    </a>
                    <a href="#initial-setup" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Initial Setup
                    </a>
                  </>
                )}
                {activeSection === "roles" && (
                  <>
                    <a href="#basic-admin" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      School - Basic Admin
                    </a>
                    <a href="#advanced-admin" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      School - Advanced Admin
                    </a>
                    <a href="#teacher" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Teacher
                    </a>
                    <a href="#student" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Student
                    </a>
                  </>
                )}
                {activeSection === "features" && (
                  <>
                    <a href="#creating-courses" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Creating Courses
                    </a>
                    <a href="#generating-evaluations" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Generating Evaluations
                    </a>
                    <a href="#managing-users" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Managing Users
                    </a>
                    <a href="#analytics" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Analytics & Insights
                    </a>
                  </>
                )}
                {activeSection === "advanced" && (
                  <>
                    <a href="#optimizing-assessments" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Optimizing Assessments
                    </a>
                    <a href="#using-analytics" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Using Analytics
                    </a>
                    <a href="#workflow-tips" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Workflow Tips
                    </a>
                  </>
                )}
                {activeSection === "troubleshooting" && (
                  <>
                    <a href="#common-issues" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Common Issues
                    </a>
                    <a href="#faqs" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      FAQs
                    </a>
                    <a href="#best-practices" className="block text-sm text-[#64748B] hover:text-[#1865c1] transition-colors">
                      Best Practices
                    </a>
                  </>
                )}
              </nav>
              <div className="mt-6 pt-6 border-t border-[#E2E8F0]">
                <p className="text-xs text-[#94A3B8] mb-2">Need help?</p>
                <a
                  href="mailto:EFAIX.model@gmail.com"
                  className="text-sm text-[#1865c1] hover:underline"
                >
                  EFAIX.model@gmail.com
                </a>
              </div>
            </Card>
          </div>

          {/* Main Content */}
          <div className="lg:col-span-2">
            {activeSection === "intro" && (
              <div className="space-y-8">
                <section id="what-is-efaix">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">What is EFAIX?</h2>
                  <Card>
                    <p className="text-[#475569] leading-relaxed mb-4">
                      EFAIX is an AI-powered educational platform that transforms course materials into high-quality 
                      assessments and provides actionable learning insights. Designed for educators, school administrators, 
                      and students, EFAIX streamlines the assessment process while delivering personalized learning support.
                    </p>
                  </Card>
                </section>

                <section id="who-for">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Who is EFAIX For?</h2>
                  <div className="grid gap-4 md:grid-cols-3">
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-2">Educators & Teachers</h3>
                      <p className="text-sm text-[#64748B]">
                        Create assessments quickly, track student performance, and identify learning gaps
                      </p>
                    </Card>
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-2">School Administrators</h3>
                      <p className="text-sm text-[#64748B]">
                        Manage users, classes, and institutional performance at scale
                      </p>
                    </Card>
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-2">Students</h3>
                      <p className="text-sm text-[#64748B]">
                        Practice independently, receive personalized feedback, and improve mastery through AI-guided support
                      </p>
                    </Card>
                  </div>
                </section>

                <section id="products">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">EFAIX Products Overview</h2>
                  <div className="space-y-4">
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-2">EVAL (Evaluation System)</h3>
                      <p className="text-sm text-[#64748B] mb-3">
                        The core assessment engine that generates quiz questions from course materials, evaluates 
                        student responses, and provides detailed performance analytics.
                      </p>
                      <p className="text-xs text-[#94A3B8]">Available across all subscription plans with varying features</p>
                    </Card>
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-2">LMS (Learning Management System)</h3>
                      <p className="text-sm text-[#64748B] mb-3">
                        A comprehensive learning platform available with School Advanced plans, offering course management, 
                        assignments, gradebook, calendar, messaging, and more.
                      </p>
                      <p className="text-xs text-[#94A3B8]">Available with School Advanced plans only</p>
                    </Card>
                  </div>
                </section>

                <section id="plans">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Subscription Plans</h2>
                  <Card>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-[#E2E8F0]">
                            <th className="text-left py-3 px-4 font-semibold text-[#0F172A]">Plan</th>
                            <th className="text-left py-3 px-4 font-semibold text-[#0F172A]">Price</th>
                            <th className="text-left py-3 px-4 font-semibold text-[#0F172A]">Best For</th>
                            <th className="text-left py-3 px-4 font-semibold text-[#0F172A]">Key Features</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-[#E2E8F0]">
                            <td className="py-3 px-4 font-medium text-[#0F172A]">Free</td>
                            <td className="py-3 px-4 text-[#64748B]">$0/month</td>
                            <td className="py-3 px-4 text-[#64748B]">Individual students</td>
                            <td className="py-3 px-4 text-[#64748B]">Limited practice quizzes, basic dashboard</td>
                          </tr>
                          <tr className="border-b border-[#E2E8F0]">
                            <td className="py-3 px-4 font-medium text-[#0F172A]">Pro</td>
                            <td className="py-3 px-4 text-[#64748B]">$5/month</td>
                            <td className="py-3 px-4 text-[#64748B]">Advanced learners</td>
                            <td className="py-3 px-4 text-[#64748B]">Unlimited practice, full reports, EFAIXBot</td>
                          </tr>
                          <tr className="border-b border-[#E2E8F0]">
                            <td className="py-3 px-4 font-medium text-[#0F172A]">School Basic</td>
                            <td className="py-3 px-4 text-[#64748B]">Custom</td>
                            <td className="py-3 px-4 text-[#64748B]">Schools & universities</td>
                            <td className="py-3 px-4 text-[#64748B]">Assigned tests, class management, admin console</td>
                          </tr>
                          <tr>
                            <td className="py-3 px-4 font-medium text-[#0F172A]">School Advanced</td>
                            <td className="py-3 px-4 text-[#64748B]">Custom</td>
                            <td className="py-3 px-4 text-[#64748B]">Enterprise institutions</td>
                            <td className="py-3 px-4 text-[#64748B]">Full LMS, advanced analytics, messaging</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </section>
              </div>
            )}

            {activeSection === "getting-started" && (
              <div className="space-y-8">
                <section id="account-creation">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Account Creation and Login</h2>
                  <Card>
                    <h3 className="text-lg font-semibold text-[#0F172A] mb-3">Creating Your Account</h3>
                    <ol className="space-y-3 list-decimal list-inside text-[#475569]">
                      <li>Visit the EFAIX website and click "Sign Up"</li>
                      <li>Choose your account type (Student, Teacher, or Admin)</li>
                      <li>Enter your email address and create a strong password</li>
                      <li>Provide your name and basic profile information</li>
                      <li>Accept the Terms of Service and Privacy Policy</li>
                      <li>Click "Create Account"</li>
                      <li>Check your email for verification and click the verification link</li>
                    </ol>
                    <div className="mt-4 p-3 bg-[#F1F5F9] rounded-lg">
                      <p className="text-sm text-[#475569]">
                        <strong>Screenshot Placeholder:</strong> Signup page with role selection
                      </p>
                    </div>
                  </Card>
                </section>

                <section id="login">
                  <Card>
                    <h3 className="text-lg font-semibold text-[#0F172A] mb-3">Logging In</h3>
                    <div className="space-y-3">
                      <div>
                        <p className="font-medium text-[#0F172A] mb-2">Standard Login:</p>
                        <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm ml-4">
                          <li>Navigate to the EFAIX login page</li>
                          <li>Enter your email and password</li>
                          <li>Click "Sign In"</li>
                          <li>You'll be redirected to your role-specific dashboard</li>
                        </ol>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A] mb-2">Google Login:</p>
                        <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm ml-4">
                          <li>Click "Continue with Google"</li>
                          <li>Select your Google account</li>
                          <li>Grant necessary permissions</li>
                          <li>Access granted automatically</li>
                        </ol>
                      </div>
                    </div>
                  </Card>
                </section>

                <section id="initial-setup">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Initial Setup</h2>
                  <div className="space-y-4">
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-3">For Students</h3>
                      <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                        <li>Click your profile icon and select "Settings"</li>
                        <li>Upload a profile photo (optional)</li>
                        <li>Update your learning preferences (Pro plan only)</li>
                        <li>Save your changes</li>
                        <li>Join a class using the class code from your teacher (School plans)</li>
                      </ol>
                    </Card>
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-3">For Teachers</h3>
                      <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                        <li>Navigate to "Settings" and complete your teacher profile</li>
                        <li>Go to "Classes" and click "Create Class"</li>
                        <li>Enter class name, description, and schedule</li>
                        <li>Click "Create" and share the class code with students</li>
                      </ol>
                    </Card>
                    <Card>
                      <h3 className="text-lg font-semibold text-[#0F172A] mb-3">For Administrators</h3>
                      <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                        <li>Access the Admin Dashboard and go to "School Settings"</li>
                        <li>Enter school name, details, and upload logo</li>
                        <li>Navigate to "Users" and add teachers and students</li>
                        <li>Create classes and assign teachers</li>
                        <li>Configure roles and permissions</li>
                      </ol>
                      <div className="mt-4 p-3 bg-[#F1F5F9] rounded-lg">
                        <p className="text-sm text-[#475569]">
                          <strong>Tip:</strong> Use bulk CSV import for large institutions to save time
                        </p>
                      </div>
                    </Card>
                  </div>
                </section>
              </div>
            )}

            {activeSection === "roles" && (
              <div className="space-y-8">
                <section id="basic-admin">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">School - Basic Admin</h2>
                  <Card className="mb-4">
                    <p className="text-[#475569] mb-4">
                      Basic admins manage users, classes, and monitor institutional performance within their school.
                    </p>
                    <h3 className="font-semibold text-[#0F172A] mb-2">Key Permissions:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>Create and manage user accounts</li>
                      <li>Organize classes and assign teachers</li>
                      <li>View school-wide reports</li>
                      <li>Access support and settings</li>
                      <li>Monitor platform usage</li>
                    </ul>
                  </Card>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Key Workflows:</h3>
                    <div className="space-y-4">
                      <div>
                        <p className="font-medium text-[#0F172A] mb-2">Managing Users:</p>
                        <ol className="space-y-1 list-decimal list-inside text-[#475569] text-sm ml-4">
                          <li>Navigate to "Users" from the admin dashboard</li>
                          <li>Search or filter by role (Student, Teacher, Admin)</li>
                          <li>Click a user to view their profile</li>
                          <li>Edit details, change roles, or deactivate accounts</li>
                          <li>Click "Save" to apply changes</li>
                        </ol>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A] mb-2">Creating Classes:</p>
                        <ol className="space-y-1 list-decimal list-inside text-[#475569] text-sm ml-4">
                          <li>Go to "Classes" and click "Create Class"</li>
                          <li>Fill in class name, description, and teacher assignment</li>
                          <li>Set schedule (optional)</li>
                          <li>Click "Create"</li>
                        </ol>
                      </div>
                    </div>
                  </Card>
                </section>

                <section id="advanced-admin">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">School - Advanced Admin</h2>
                  <Card>
                    <p className="text-[#475569] mb-4">
                      Advanced admins have all Basic Admin capabilities plus full access to LMS features, 
                      enabling comprehensive learning management.
                    </p>
                    <h3 className="font-semibold text-[#0F172A] mb-2">Additional Features:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>Full LMS configuration and management</li>
                      <li>Advanced analytics and reporting</li>
                      <li>Course content management</li>
                      <li>Certificate generation and management</li>
                      <li>Messaging system administration</li>
                      <li>Group management</li>
                    </ul>
                  </Card>
                </section>

                <section id="teacher">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Teacher</h2>
                  <Card className="mb-4">
                    <p className="text-[#475569] mb-4">
                      Teachers create assessments, manage classes, track student performance, and provide 
                      personalized learning support.
                    </p>
                    <h3 className="font-semibold text-[#0F172A] mb-2">Key Features:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>Create and manage quizzes/assessments</li>
                      <li>Assign tests to classes</li>
                      <li>Access student reports and analytics</li>
                      <li>Manage class rosters</li>
                      <li>Full LMS features (School Advanced plans)</li>
                    </ul>
                  </Card>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Quick Start:</h3>
                    <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                      <li>Upload course files in the Quiz Studio</li>
                      <li>Configure quiz parameters (questions, difficulty, type)</li>
                      <li>Generate and review questions</li>
                      <li>Edit as needed and publish</li>
                      <li>Assign to classes and monitor results in Reports</li>
                    </ol>
                  </Card>
                </section>

                <section id="student">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Student</h2>
                  <Card className="mb-4">
                    <p className="text-[#475569] mb-4">
                      Students complete assessments, practice independently, track their progress, and receive 
                      AI-powered learning support.
                    </p>
                    <h3 className="font-semibold text-[#0F172A] mb-2">Features by Plan:</h3>
                    <div className="space-y-3 text-sm">
                      <div>
                        <p className="font-medium text-[#0F172A]">Free Plan:</p>
                        <p className="text-[#64748B]">Limited practice quizzes, basic dashboard, course organization</p>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A]">Pro Plan:</p>
                        <p className="text-[#64748B]">Unlimited practice, full reports, weakness analysis, complete EFAIXBot access</p>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A]">School Plans:</p>
                        <p className="text-[#64748B]">Assigned tests, class enrollment, full LMS access (Advanced)</p>
                      </div>
                    </div>
                  </Card>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Quick Start:</h3>
                    <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                      <li>Join a class (School plans) or go to Practice</li>
                      <li>Complete assigned quizzes or generate practice sessions</li>
                      <li>Review results and mastery insights</li>
                      <li>Ask EFAIXBot for help on difficult concepts</li>
                      <li>Track your progress in Reports and Weaknesses pages</li>
                    </ol>
                  </Card>
                </section>
              </div>
            )}

            {activeSection === "features" && (
              <div className="space-y-8">
                <section id="creating-courses">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Creating Courses and Uploading Materials</h2>
                  <Card>
                    <p className="text-[#475569] mb-4">
                      Upload course materials to generate assessments or organize learning content.
                    </p>
                    <h3 className="font-semibold text-[#0F172A] mb-2">Supported File Formats:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1 mb-4">
                      <li>PDF documents (up to 50MB)</li>
                      <li>PowerPoint presentations (PPTX)</li>
                      <li>Word documents (DOCX)</li>
                    </ul>
                    <h3 className="font-semibold text-[#0F172A] mb-2">Best Practices:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>Use clear, descriptive file names</li>
                      <li>Keep files under 50 pages for optimal processing</li>
                      <li>Organize materials by topic or module</li>
                      <li>Remove outdated content regularly</li>
                    </ul>
                  </Card>
                </section>

                <section id="generating-evaluations">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Generating Evaluations</h2>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Step-by-Step Process:</h3>
                    <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                      <li>Open Quiz Studio and upload course materials</li>
                      <li>Configure parameters:
                        <ul className="list-disc list-inside ml-6 mt-1 text-xs">
                          <li>Number of questions (10-50, recommend 15-20)</li>
                          <li>Difficulty mix (Easy/Medium/Hard)</li>
                          <li>Question types</li>
                          <li>Bloom's Taxonomy levels (optional)</li>
                        </ul>
                      </li>
                      <li>Click "Generate Quiz" and wait (typically 30-90 seconds)</li>
                      <li>Review generated questions</li>
                      <li>Edit questions if needed</li>
                      <li>Save or publish immediately</li>
                      <li>Assign to classes</li>
                    </ol>
                    <div className="mt-4 p-3 bg-[#FEF3C7] border border-[#FCD34D] rounded-lg">
                      <p className="text-sm text-[#92400E]">
                        <strong>Important:</strong> Always review AI-generated questions before publishing to ensure accuracy and clarity.
                      </p>
                    </div>
                  </Card>
                </section>

                <section id="managing-users">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Managing Users and Classes</h2>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">User Management:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1 mb-4">
                      <li>Add users individually or via bulk CSV import</li>
                      <li>Assign roles (Student, Teacher, Admin)</li>
                      <li>Manage permissions and access</li>
                      <li>Deactivate or remove users as needed</li>
                    </ul>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Class Management:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>Create classes with clear names and descriptions</li>
                      <li>Assign teachers to classes</li>
                      <li>Share class codes with students for enrollment</li>
                      <li>Monitor class rosters and activity</li>
                    </ul>
                  </Card>
                </section>

                <section id="analytics">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Analytics and Performance Insights</h2>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Key Metrics:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1 mb-4">
                      <li>Overall and individual student scores</li>
                      <li>Completion rates and engagement</li>
                      <li>Concept-level mastery analysis</li>
                      <li>Question difficulty and performance</li>
                      <li>Time spent on assessments</li>
                    </ul>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Using Reports Effectively:</h3>
                    <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                      <li>Review analytics on a regular schedule</li>
                      <li>Compare current to historical data</li>
                      <li>Identify outliers and trends</li>
                      <li>Take action on concerning patterns</li>
                      <li>Export reports for further analysis</li>
                    </ol>
                  </Card>
                </section>
              </div>
            )}

            {activeSection === "advanced" && (
              <div className="space-y-8">
                <section id="optimizing-assessments">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Optimizing Assessments</h2>
                  <Card className="mb-4">
                    <h3 className="font-semibold text-[#0F172A] mb-3">Difficulty Calibration:</h3>
                    <div className="space-y-2 text-sm">
                      <p className="text-[#475569]">
                        <strong>Formative assessments:</strong> 40% easy, 40% medium, 20% hard
                      </p>
                      <p className="text-[#475569]">
                        <strong>Summative assessments:</strong> 20% easy, 50% medium, 30% hard
                      </p>
                    </div>
                  </Card>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Bloom's Taxonomy Distribution:</h3>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>20% Knowledge (define, recall)</li>
                      <li>30% Comprehension (explain, summarize)</li>
                      <li>30% Application (apply, solve)</li>
                      <li>20% Higher-order (analyze, evaluate)</li>
                    </ul>
                  </Card>
                </section>

                <section id="using-analytics">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Using Analytics Effectively</h2>
                  <Card>
                    <h3 className="font-semibold text-[#0F172A] mb-3">Data-Driven Instruction:</h3>
                    <ol className="space-y-2 list-decimal list-inside text-[#475569] text-sm">
                      <li>Review concept mastery reports regularly</li>
                      <li>Identify concepts with &lt;70% mastery</li>
                      <li>Provide additional resources for weak areas</li>
                      <li>Create targeted practice sessions</li>
                      <li>Reassess to measure improvement</li>
                    </ol>
                  </Card>
                </section>

                <section id="workflow-tips">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Workflow Tips for Large Institutions</h2>
                  <Card>
                    <ul className="list-disc list-inside text-[#64748B] text-sm space-y-1">
                      <li>Use bulk CSV import for new classes</li>
                      <li>Create standardized role templates</li>
                      <li>Establish content libraries</li>
                      <li>Share high-performing content across departments</li>
                      <li>Implement tiered support structure</li>
                      <li>Schedule regular training sessions</li>
                    </ul>
                  </Card>
                </section>
              </div>
            )}

            {activeSection === "troubleshooting" && (
              <div className="space-y-8">
                <section id="common-issues">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Common Issues and Solutions</h2>
                  <div className="space-y-4">
                    <Card>
                      <h3 className="font-semibold text-[#0F172A] mb-2">Login Issues</h3>
                      <div className="space-y-2 text-sm">
                        <div>
                          <p className="font-medium text-[#0F172A]">Forgot password:</p>
                          <p className="text-[#64748B]">
                            Click "Forgot Password" → Enter email → Check inbox for reset link
                          </p>
                        </div>
                        <div>
                          <p className="font-medium text-[#0F172A]">Can't log in with Google:</p>
                          <p className="text-[#64748B]">
                            Ensure pop-ups are allowed → Clear browser cache → Try different browser
                          </p>
                        </div>
                      </div>
                    </Card>

                    <Card>
                      <h3 className="font-semibold text-[#0F172A] mb-2">Quiz Generation Issues</h3>
                      <div className="space-y-2 text-sm">
                        <div>
                          <p className="font-medium text-[#0F172A]">Generation timeout:</p>
                          <p className="text-[#64748B]">
                            Reduce question count → Use smaller files → Check connection
                          </p>
                        </div>
                        <div>
                          <p className="font-medium text-[#0F172A]">Poor quality questions:</p>
                          <p className="text-[#64748B]">
                            Use well-structured materials → Set specific topics → Review before publishing
                          </p>
                        </div>
                      </div>
                    </Card>
                  </div>
                </section>

                <section id="faqs">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Frequently Asked Questions</h2>
                  <Card>
                    <div className="space-y-3 text-sm">
                      <div>
                        <p className="font-medium text-[#0F172A]">Q: What file types are supported?</p>
                        <p className="text-[#64748B]">A: PDF, PPTX, and DOCX files up to 50MB.</p>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A]">Q: How long does generation take?</p>
                        <p className="text-[#64748B]">A: Typically 30-90 seconds depending on size.</p>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A]">Q: Can I edit generated questions?</p>
                        <p className="text-[#64748B]">A: Yes, always review and edit before publishing.</p>
                      </div>
                      <div>
                        <p className="font-medium text-[#0F172A]">Q: Is my data secure?</p>
                        <p className="text-[#64748B]">A: Yes, industry-standard encryption is used.</p>
                      </div>
                    </div>
                  </Card>
                </section>

                <section id="best-practices">
                  <h2 className="text-2xl font-bold text-[#0F172A] mb-4">Best Practices</h2>
                  <Card>
                    <ul className="space-y-2 list-disc list-inside text-[#64748B] text-sm">
                      <li>Use latest browser versions</li>
                      <li>Test quizzes before assigning</li>
                      <li>Review analytics regularly</li>
                      <li>Use clear naming conventions</li>
                      <li>Export important reports</li>
                      <li>Clear cache monthly</li>
                      <li>Provide user feedback</li>
                      <li>Document workflows</li>
                      <li>Conduct user training</li>
                    </ul>
                  </Card>
                </section>
              </div>
            )}

            {/* Back to Home Button */}
            <div className="mt-10 flex justify-center">
              <Button onClick={() => navigate("/")}>Back to Home</Button>
            </div>

            {/* Footer */}
            <div className="mt-8 pt-8 border-t border-[#E2E8F0] text-center">
              <p className="text-sm text-[#64748B] mb-2">
                For complete documentation, see{" "}
                <a
                  href="https://github.com/Efaix/EFAIX/blob/main/USER_GUIDE.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1865c1] hover:underline"
                >
                  USER_GUIDE.md
                </a>
              </p>
              <p className="text-sm text-[#64748B] mb-2">
                Need help? Email{" "}
                <a href="mailto:EFAIX.model@gmail.com" className="text-[#1865c1] hover:underline">
                  EFAIX.model@gmail.com
                </a>
              </p>
              <p className="text-xs text-[#94A3B8] mt-4">Last updated: January 2026</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
