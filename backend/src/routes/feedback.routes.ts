import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PlatformFeedbackModel, UserModel, TeacherProfileModel, InstitutionModel } from '../db/mongodb';
import { authenticateJWT, requireRole } from '../middleware/authMiddleware';

const router = Router();

const CreateFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(5, 'Please write at least 5 characters of feedback.').max(600),
  organizationOrTitle: z.string().trim().max(120).optional(),
});

const UpdateStatusSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED', 'REJECTED']),
});

// GET /api/v1/feedback/approved - Public endpoint for Landing Page above Footer
router.get('/approved', async (req: Request, res: Response) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 12, 50);
    const reviews = await PlatformFeedbackModel.find({ status: 'APPROVED' })
      .sort({ reviewedAt: -1, createdAt: -1 })
      .limit(limit)
      .lean();

    return res.json({
      success: true,
      reviews,
    });
  } catch (err: any) {
    console.error('Error fetching approved feedback:', err);
    return res.status(500).json({ success: false, message: 'Failed to load reviews.' });
  }
});

// GET /api/v1/feedback/my-status - Check if logged-in Job Seeker or Job Poster has submitted feedback
router.get('/my-status', authenticateJWT, requireRole(['TEACHER', 'EMPLOYER']), async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    const myReviews = await PlatformFeedbackModel.find({ userId })
      .sort({ createdAt: -1 })
      .lean();

    const latestReview = myReviews[0] || null;
    const hasSubmitted = Boolean(
      latestReview && (latestReview.status === 'PENDING' || latestReview.status === 'APPROVED')
    );

    return res.json({
      success: true,
      hasSubmitted,
      latestReview,
      reviews: myReviews,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to check feedback status.' });
  }
});

// POST /api/v1/feedback - Submit review from Job Seeker or Job Poster (starts as PENDING for Admin approval)
router.post('/', authenticateJWT, requireRole(['TEACHER', 'EMPLOYER']), async (req: Request, res: Response) => {
  const parsed = CreateFeedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: parsed.error.issues[0]?.message || 'Invalid feedback input.',
    });
  }

  try {
    const userId = req.user!.id;
    const userRole = req.user!.role as 'TEACHER' | 'EMPLOYER';
    const userRecord: any = await UserModel.findOne({ id: userId }).lean();
    const userName = userRecord?.fullName || req.user!.email || 'SikchaKhub Member';

    let orgOrTitle = parsed.data.organizationOrTitle || '';
    if (!orgOrTitle) {
      if (userRole === 'EMPLOYER') {
        const inst: any = await InstitutionModel.findOne({ ownerId: userId }).lean();
        orgOrTitle = inst ? `${inst.name}${inst.city ? ` • ${inst.city}` : ''}` : 'Verified Institution';
      } else {
        const prof: any = await TeacherProfileModel.findOne({ userId }).lean();
        orgOrTitle = prof
          ? `${prof.subjects?.[0] || 'Educator'}${prof.currentCity ? ` • ${prof.currentCity}` : ''}`
          : 'Verified Educator';
      }
    }

    const review = await PlatformFeedbackModel.create({
      id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      userName,
      userRole,
      organizationOrTitle: orgOrTitle,
      rating: parsed.data.rating,
      comment: parsed.data.comment,
      status: 'PENDING',
    });

    return res.status(201).json({
      success: true,
      message: 'Thank you! Your review has been submitted for Admin approval.',
      review,
    });
  } catch (err: any) {
    console.error('Error submitting feedback:', err);
    return res.status(500).json({ success: false, message: 'Failed to submit feedback.' });
  }
});

// GET /api/v1/feedback/admin - List all reviews for Super Admin / HR moderation
router.get('/admin', authenticateJWT, requireRole(['ADMIN', 'HR']), async (req: Request, res: Response) => {
  try {
    const statusFilter = req.query.status as string | undefined;
    const query: any = {};
    if (statusFilter && ['PENDING', 'APPROVED', 'REJECTED'].includes(statusFilter)) {
      query.status = statusFilter;
    }

    const reviews = await PlatformFeedbackModel.find(query)
      .sort({ createdAt: -1 })
      .lean();

    const allReviews = await PlatformFeedbackModel.find({}).select('status').lean();
    const counts = {
      total: allReviews.length,
      pending: allReviews.filter((r: any) => r.status === 'PENDING').length,
      approved: allReviews.filter((r: any) => r.status === 'APPROVED').length,
      rejected: allReviews.filter((r: any) => r.status === 'REJECTED').length,
    };

    return res.json({
      success: true,
      reviews,
      counts,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to load feedback list.' });
  }
});

// PATCH /api/v1/feedback/admin/:id/status - Admin approves or rejects a review
router.patch('/admin/:id/status', authenticateJWT, requireRole(['ADMIN', 'HR']), async (req: Request, res: Response) => {
  const parsed = UpdateStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Invalid status value.' });
  }

  try {
    const updated = await PlatformFeedbackModel.findOneAndUpdate(
      { id: req.params.id },
      {
        status: parsed.data.status,
        reviewedBy: req.user!.email || req.user!.id,
        reviewedAt: new Date(),
      },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Review not found.' });
    }

    return res.json({
      success: true,
      message: `Review ${parsed.data.status.toLowerCase()} successfully.`,
      review: updated,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to update review status.' });
  }
});

// DELETE /api/v1/feedback/admin/:id - Admin deletes a review
router.delete('/admin/:id', authenticateJWT, requireRole(['ADMIN', 'HR']), async (req: Request, res: Response) => {
  try {
    const deleted = await PlatformFeedbackModel.findOneAndDelete({ id: req.params.id }).lean();
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Review not found.' });
    }
    return res.json({ success: true, message: 'Review deleted.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, message: 'Failed to delete review.' });
  }
});

export default router;
