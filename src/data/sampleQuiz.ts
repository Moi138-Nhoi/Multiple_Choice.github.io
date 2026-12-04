import { QuizDeck } from '../types/quiz';

export function createSampleDeck(): QuizDeck {
  const now = Date.now();
  return {
    id: 'sample-deck-tthcm-demo',
    title: 'Đề mẫu: Tư tưởng Hồ Chí Minh (5 câu dùng thử)',
    fileName: 'De_mau_TTHCM_5_cau.json',
    fileType: 'sample',
    createdAt: now,
    updatedAt: now,
    attemptedQuestionIds: [],
    wrongQuestionIds: [],
    correctQuestionIds: [],
    parseStats: {
      detectedByInline: 5,
      missingAnswers: 0,
    },
    questions: [
      {
        id: 'sample-q-1',
        originalNumber: 1,
        chapter: 'Chương 1',
        code: 'C1-DEMO-01',
        question:
          'Khái niệm Tư tưởng Hồ Chí Minh được Đảng Cộng sản Việt Nam chính thức nêu đầy đủ lần đầu tiên tại Đại hội đại biểu toàn quốc lần thứ mấy?',
        options: [
          { id: 'A', text: 'Đại hội đại biểu toàn quốc lần thứ XI (năm 2011)' },
          { id: 'B', text: 'Đại hội đại biểu toàn quốc lần thứ VII (năm 1991)' },
          { id: 'C', text: 'Đại hội đại biểu toàn quốc lần thứ IX (năm 2001)' },
          { id: 'D', text: 'Đại hội đại biểu toàn quốc lần thứ X (năm 2006)' },
        ],
        correctOptionId: 'A',
        explanation:
          'Đại hội XI (2011) đã nêu khái niệm hoàn chỉnh và đầy đủ nhất về Tư tưởng Hồ Chí Minh (phát triển từ khái niệm tại Đại hội IX năm 2001).',
        detectionSource: 'json',
      },
      {
        id: 'sample-q-2',
        originalNumber: 2,
        chapter: 'Chương 2',
        code: 'C2-DEMO-02',
        question:
          'Trong các cơ sở hình thành tư tưởng Hồ Chí Minh, tiền đề lý luận nào giữ vai trò quyết định bản chất cách mạng và khoa học của tư tưởng Người?',
        options: [
          { id: 'A', text: 'Chủ nghĩa Mác - Lênin' },
          { id: 'B', text: 'Giá trị truyền thống tốt đẹp của dân tộc Việt Nam' },
          { id: 'C', text: 'Tinh hoa văn hóa phương Đông (Nho giáo, Phật giáo)' },
          { id: 'D', text: 'Tinh hoa văn hóa phương Tây (Tư tưởng dân chủ tư sản)' },
        ],
        correctOptionId: 'A',
        explanation:
          'Chủ nghĩa Mác - Lênin là cơ sở thế giới quan và phương pháp luận, quyết định bước nhảy vọt về chất trong tư tưởng Hồ Chí Minh.',
        detectionSource: 'json',
      },
      {
        id: 'sample-q-3',
        originalNumber: 3,
        chapter: 'Chương 3',
        code: 'C3-DEMO-03',
        question:
          'Theo tư tưởng Hồ Chí Minh, nội dung cốt lõi của vấn đề dân tộc thuộc địa là gì?',
        options: [
          { id: 'A', text: 'Độc lập, tự do gắn liền với chủ nghĩa xã hội' },
          { id: 'B', text: 'Phát triển kinh tế thị trường định hướng xã hội chủ nghĩa' },
          { id: 'C', text: 'Mở rộng hợp tác quốc tế đa phương, đa dạng hóa' },
          { id: 'D', text: 'Xây dựng nền văn hóa tiên tiến, đậm đà bản sắc dân tộc' },
        ],
        correctOptionId: 'A',
        explanation:
          'Độc lập dân tộc gắn liền với chủ nghĩa xã hội là tư tưởng xuyên suốt, cốt lõi trong hệ thống tư tưởng Hồ Chí Minh.',
        detectionSource: 'json',
      },
      {
        id: 'sample-q-4',
        originalNumber: 4,
        chapter: 'Chương 4',
        code: 'C4-DEMO-04',
        question:
          'Theo Hồ Chí Minh, những đặc trưng cơ bản của Nhà nước Việt Nam mới là gì?',
        options: [
          { id: 'A', text: 'Nhà nước của nhân dân' },
          { id: 'B', text: 'Nhà nước do nhân dân' },
          { id: 'C', text: 'Nhà nước vì nhân dân' },
          { id: 'D', text: 'Cả ba phương án kia đều đúng' },
        ],
        correctOptionId: 'D',
        explanation:
          'Hồ Chí Minh khẳng định Nhà nước ta là Nhà nước của nhân dân, do nhân dân và vì nhân dân.',
        detectionSource: 'json',
      },
      {
        id: 'sample-q-5',
        originalNumber: 5,
        chapter: 'Chương 6',
        code: 'C6-DEMO-05',
        question:
          'Trong các chuẩn mực đạo đức cách mạng theo tư tưởng Hồ Chí Minh, phẩm chất nào được Người ví như "gốc của cây, nguồn của sông"?',
        options: [
          { id: 'A', text: 'Đạo đức cách mạng (Cần, Kiệm, Liêm, Chính, Chí công vô tư)' },
          { id: 'B', text: 'Trình độ chuyên môn kỹ thuật cao' },
          { id: 'C', text: 'Kinh nghiệm quản lý hành chính lâu năm' },
          { id: 'D', text: 'Khả năng ngoại giao và giao tiếp quốc tế' },
        ],
        correctOptionId: 'A',
        explanation:
          'Hồ Chí Minh dạy: "Cũng như sông thì có nguồn mới có nước... Người cách mạng phải có đạo đức, không có đạo đức thì dù tài giỏi mấy cũng không lãnh đạo được nhân dân."',
        detectionSource: 'json',
      },
    ],
  };
}
