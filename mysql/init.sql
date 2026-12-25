-- BookLoop schema and seed data for MySQL 8.0.
-- This file runs once when the named volume is first initialised.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE DATABASE IF NOT EXISTS bookloop
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;
USE bookloop;

CREATE TABLE IF NOT EXISTS books (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(120) NOT NULL,
  author VARCHAR(100) NOT NULL,
  category VARCHAR(20) NOT NULL,
  condition_label VARCHAR(16) NOT NULL,
  price DECIMAL(8,2) NOT NULL,
  original_price DECIMAL(8,2) NULL,
  owner_name VARCHAR(32) NOT NULL,
  campus VARCHAR(32) NOT NULL DEFAULT '中心校区',
  description VARCHAR(500) NOT NULL DEFAULT '',
  cover VARCHAR(16) NOT NULL DEFAULT 'forest',
  status ENUM('available', 'reserved', 'exchanged') NOT NULL DEFAULT 'available',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_books_category (category),
  KEY idx_books_status (status),
  KEY idx_books_created_at (created_at),
  CONSTRAINT chk_books_price CHECK (price >= 0),
  CONSTRAINT chk_books_original_price CHECK (original_price IS NULL OR original_price >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO books
  (title, author, category, condition_label, price, original_price, owner_name, campus, description, cover, status, created_at)
VALUES
  ('Python编程：从入门到实践（第3版）', '埃里克·马瑟斯', '计算机', '九成新', 38.00, 89.80, '林同学', '东校区', '自学入门经典，重点章节有少量铅笔批注，附赠一份手写学习思维导图。', 'ink', 'available', DATE_SUB(NOW(), INTERVAL 1 HOUR)),
  ('算法导论（原书第3版）', '托马斯·科尔曼 等', '计算机', '八成新', 52.00, 128.00, '周同学', '北校区', '考研与算法课参考书，封面有轻微使用痕迹，内页干净、无缺页。', 'forest', 'reserved', DATE_SUB(NOW(), INTERVAL 30 HOUR)),
  ('活着', '余华', '文学', '九成新', 12.00, 45.00, '陈同学', '东校区', '一口气读完的好故事。书本保存得很好，希望在图书馆之外的角落继续被翻开。', 'sunset', 'available', DATE_SUB(NOW(), INTERVAL 11 HOUR)),
  ('百年孤独', '加西亚·马尔克斯', '文学', '八成新', 18.00, 55.00, '苏同学', '中心校区', '范晔译本，书脊完整，有少量阅读划线。适合喜欢魔幻现实主义的你。', 'gold', 'available', DATE_SUB(NOW(), INTERVAL 13 HOUR)),
  ('思考，快与慢', '丹尼尔·卡尼曼', '社科', '九成新', 26.00, 88.00, '何同学', '西校区', '行为经济学与心理学必读。读完会对“直觉”和“判断”有全新的认识。', 'ocean', 'available', DATE_SUB(NOW(), INTERVAL 6 HOUR)),
  ('置身事内：中国政府与经济发展', '兰小欢', '社科', '九成新', 24.00, 65.00, '许同学', '中心校区', '用清晰的框架理解中国经济运行，书内有几处铅笔划线，可擦除。', 'rust', 'available', DATE_SUB(NOW(), INTERVAL 20 HOUR)),
  ('艺术的故事', '贡布里希', '艺术', '八成新', 68.00, 280.00, '唐同学', '东校区', '艺术史入门经典，铜版纸彩印。书体较厚但保存完好，适合慢慢读。', 'plum', 'available', DATE_SUB(NOW(), INTERVAL 3 HOUR)),
  ('写给大家看的设计书（第4版）', 'Robin Williams', '艺术', '九成新', 28.00, 79.00, '江同学', '西校区', '设计入门四原则讲得非常直白，做海报、PPT 和网页排版都很实用。', 'coral', 'available', DATE_SUB(NOW(), INTERVAL 17 HOUR)),
  ('时间简史', '史蒂芬·霍金', '科普', '九成新', 15.00, 45.00, '叶同学', '北校区', '从宇宙大爆炸到黑洞，一本打开想象力的科普经典，内页整洁。', 'night', 'available', DATE_SUB(NOW(), INTERVAL 8 HOUR)),
  ('万物简史', '比尔·布莱森', '科普', '八成新', 22.00, 68.00, '沈同学', '中心校区', '用幽默的笔触讲述科学发现的故事，适合碎片时间阅读。', 'moss', 'available', DATE_SUB(NOW(), INTERVAL 24 HOUR)),
  ('新概念英语 3：培养技能', '亚历山大 等', '外语', '八成新', 16.00, 48.90, '顾同学', '东校区', '经典英语学习教材，有学习笔记但字迹工整，适合想系统提升阅读写作的同学。', 'teal', 'available', DATE_SUB(NOW(), INTERVAL 9 HOUR)),
  ('你好，法语！A1', '法国阿歇特出版集团', '外语', '全新', 45.00, 98.00, '白同学', '西校区', '二外法语课程用书，全新未拆封，如有需要可附赠配套练习册。', 'rose', 'available', DATE_SUB(NOW(), INTERVAL 28 HOUR));
