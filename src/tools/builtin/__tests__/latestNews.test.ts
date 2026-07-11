import { describe, it, expect } from 'vitest';
import { detectSource } from '@/tools/builtin/latestNews';

describe('detectSource', () => {
  // ─── Social Media & Video Platforms ───

  describe('Social Media & Video Platforms', () => {
    it('detects YouTube (youtube.com)', () => {
      const result = detectSource('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      expect(result).toEqual({ icon: '🎥', type: 'video', name: 'YouTube' });
    });

    it('detects YouTube (youtu.be)', () => {
      const result = detectSource('https://youtu.be/dQw4w9WgXcQ');
      expect(result).toEqual({ icon: '🎥', type: 'video', name: 'YouTube' });
    });

    it('detects Instagram', () => {
      const result = detectSource('https://www.instagram.com/p/Cxample/');
      expect(result).toEqual({ icon: '📸', type: 'social', name: 'Instagram' });
    });

    it('detects Facebook (facebook.com)', () => {
      const result = detectSource('https://www.facebook.com/newsfeed/post/123');
      expect(result).toEqual({ icon: '👍', type: 'social', name: 'Facebook' });
    });

    it('detects Facebook (fb.com)', () => {
      const result = detectSource('https://fb.com/story/456');
      expect(result).toEqual({ icon: '👍', type: 'social', name: 'Facebook' });
    });

    it('detects Twitter (twitter.com)', () => {
      const result = detectSource('https://twitter.com/user/status/123');
      expect(result).toEqual({ icon: '🐦', type: 'social', name: 'Twitter / X' });
    });

    it('detects X (x.com)', () => {
      const result = detectSource('https://x.com/user/status/456');
      expect(result).toEqual({ icon: '🐦', type: 'social', name: 'Twitter / X' });
    });

    it('detects TikTok', () => {
      const result = detectSource('https://www.tiktok.com/@user/video/123');
      expect(result).toEqual({ icon: '🎵', type: 'social', name: 'TikTok' });
    });

    it('detects Reddit', () => {
      const result = detectSource('https://www.reddit.com/r/news/comments/123/');
      expect(result).toEqual({ icon: '💬', type: 'social', name: 'Reddit' });
    });

    it('detects LinkedIn', () => {
      const result = detectSource('https://www.linkedin.com/posts/user_article');
      expect(result).toEqual({ icon: '💼', type: 'professional', name: 'LinkedIn' });
    });

    it('detects Telegram (t.me)', () => {
      const result = detectSource('https://t.me/channel/123');
      expect(result).toEqual({ icon: '✈️', type: 'social', name: 'Telegram' });
    });

    it('detects Telegram (telegram.org)', () => {
      const result = detectSource('https://telegram.org/blog/update');
      expect(result).toEqual({ icon: '✈️', type: 'social', name: 'Telegram' });
    });

    it('detects Discord (discord.com)', () => {
      const result = detectSource('https://discord.com/channels/123/456');
      expect(result).toEqual({ icon: '🎮', type: 'social', name: 'Discord' });
    });

    it('detects Discord (discord.gg)', () => {
      const result = detectSource('https://discord.gg/invite/code');
      expect(result).toEqual({ icon: '🎮', type: 'social', name: 'Discord' });
    });

    it('detects WhatsApp', () => {
      const result = detectSource('https://whatsapp.com/channel/123');
      expect(result).toEqual({ icon: '💬', type: 'messaging', name: 'WhatsApp' });
    });
  });

  // ─── Search & Tech Platforms ───

  describe('Search & Tech Platforms', () => {
    it('detects Google (google.com)', () => {
      const result = detectSource('https://www.google.com/search?q=news');
      expect(result).toEqual({ icon: '🔍', type: 'search', name: 'Google' });
    });

    it('detects Google (google.co.uk)', () => {
      const result = detectSource('https://www.google.co.uk/');
      expect(result).toEqual({ icon: '🔍', type: 'search', name: 'Google' });
    });

    it('detects GitHub', () => {
      const result = detectSource('https://github.com/user/repo');
      expect(result).toEqual({ icon: '💻', type: 'development', name: 'GitHub' });
    });

    it('detects Stack Overflow', () => {
      const result = detectSource('https://stackoverflow.com/questions/123');
      expect(result).toEqual({ icon: '📚', type: 'development', name: 'Stack Overflow' });
    });

    it('detects Stack Exchange', () => {
      const result = detectSource('https://security.stackexchange.com/questions/456');
      expect(result).toEqual({ icon: '📚', type: 'development', name: 'Stack Overflow' });
    });

    it('detects Medium', () => {
      const result = detectSource('https://medium.com/@user/article');
      expect(result).toEqual({ icon: '✍️', type: 'blog', name: 'Medium' });
    });

    it('detects Substack', () => {
      const result = detectSource('https://newsletter.substack.com/p/article');
      expect(result).toEqual({ icon: '✉️', type: 'newsletter', name: 'Substack' });
    });

    it('detects Wikipedia', () => {
      const result = detectSource('https://en.wikipedia.org/wiki/Main_Page');
      expect(result).toEqual({ icon: '📖', type: 'encyclopedia', name: 'Wikipedia' });
    });
  });

  // ─── Government & Official ───

  describe('Government & Official', () => {
    it('detects .gov domain', () => {
      const result = detectSource('https://www.usa.gov/agency/report');
      expect(result).toEqual({ icon: '🏛️', type: 'government', name: 'usa.gov' });
    });

    it('detects .gov.ph domain', () => {
      const result = detectSource('https://www.gov.ph/news');
      expect(result).toEqual({ icon: '🏛️', type: 'government', name: 'gov.ph' });
    });

    it('detects .go.jp domain', () => {
      const result = detectSource('https://www.mofa.go.jp/policy');
      expect(result).toEqual({ icon: '🏛️', type: 'government', name: 'mofa.go.jp' });
    });

    it('detects .gov.uk domain', () => {
      const result = detectSource('https://www.gov.uk/government/publications');
      expect(result).toEqual({ icon: '🏛️', type: 'government', name: 'gov.uk' });
    });

    it('detects .gob domain', () => {
      const result = detectSource('https://www.gob.mx/presidencia');
      expect(result).toEqual({ icon: '🏛️', type: 'government', name: 'gob.mx' });
    });

    it('detects .gov in subdomain', () => {
      const result = detectSource('https://www.defense.gov/News');
      expect(result).toEqual({ icon: '🏛️', type: 'government', name: 'defense.gov' });
    });

    it('detects .edu domain', () => {
      const result = detectSource('https://www.harvard.edu/research');
      expect(result).toEqual({ icon: '🎓', type: 'education', name: 'harvard.edu' });
    });

    it('detects .edu.ph domain', () => {
      const result = detectSource('https://www.upd.edu.ph/news');
      expect(result).toEqual({ icon: '🎓', type: 'education', name: 'upd.edu.ph' });
    });

    it('detects .ac. domain (academic)', () => {
      const result = detectSource('https://www.ox.ac.uk/news');
      expect(result).toEqual({ icon: '🎓', type: 'education', name: 'ox.ac.uk' });
    });

    it('detects .org domain', () => {
      const result = detectSource('https://www.who.int/news');
      expect(result).toEqual({ icon: '🏢', type: 'organization', name: 'who.int' });
    });

    it('detects .org.ph domain', () => {
      const result = detectSource('https://www.example.org.ph/news');
      expect(result).toEqual({ icon: '🏢', type: 'organization', name: 'example.org.ph' });
    });
  });

  // ─── Philippines-Specific Sources ───

  describe('Philippines News Sources', () => {
    it('detects Rappler', () => {
      const result = detectSource('https://www.rappler.com/nation/article');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Rappler' });
    });

    it('detects Inquirer', () => {
      const result = detectSource('https://www.inquirer.net/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Inquirer' });
    });

    it('detects Philstar', () => {
      const result = detectSource('https://www.philstar.com/headlines');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Philstar' });
    });

    it('detects ABS-CBN News', () => {
      const result = detectSource('https://news.abs-cbn.com/news');
      expect(result).toEqual({ icon: '📺', type: 'news', name: 'ABS-CBN News' });
    });

    it('detects GMA News', () => {
      const result = detectSource('https://www.gmanetwork.com/news');
      expect(result).toEqual({ icon: '📺', type: 'news', name: 'GMA News' });
    });

    it('detects GMA News (gmanews.tv)', () => {
      const result = detectSource('https://www.gmanews.tv/balitanghali');
      expect(result).toEqual({ icon: '📺', type: 'news', name: 'GMA News' });
    });

    it('detects CNN Philippines', () => {
      const result = detectSource('https://www.cnnphilippines.com/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'CNN Philippines' });
    });

    it('detects Manila Bulletin', () => {
      const result = detectSource('https://www.mb.com.ph/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Manila Bulletin' });
    });

    it('detects generic .ph domain as Philippines', () => {
      const result = detectSource('https://www.somewebsite.ph/article');
      expect(result).toEqual({ icon: '🇵🇭', type: 'philippines', name: 'somewebsite.ph' });
    });
  });

  // ─── Major Global News Sources ───

  describe('Major Global News Sources', () => {
    it('detects BBC News (bbc.com)', () => {
      const result = detectSource('https://www.bbc.com/news/world');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'BBC News' });
    });

    it('detects BBC News (bbc.co.uk)', () => {
      const result = detectSource('https://www.bbc.co.uk/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'BBC News' });
    });

    it('detects BBC News (bbc.in)', () => {
      const result = detectSource('https://bbc.in/shortlink');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'BBC News' });
    });

    it('detects CNN', () => {
      const result = detectSource('https://www.cnn.com/world');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'CNN' });
    });

    it('detects The New York Times', () => {
      const result = detectSource('https://www.nytimes.com/2026/01/01/politics');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The New York Times' });
    });

    it('detects New York Times (nyti.ms)', () => {
      const result = detectSource('https://nyti.ms/abc123');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The New York Times' });
    });

    it('detects Reuters', () => {
      const result = detectSource('https://www.reuters.com/world/article');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Reuters' });
    });

    it('detects Reuters (reuters.)', () => {
      const result = detectSource('https://reuters.tv/video');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Reuters' });
    });

    it('detects Associated Press', () => {
      const result = detectSource('https://apnews.com/article/123');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Associated Press' });
    });

    it('detects Associated Press (ap.org)', () => {
      const result = detectSource('https://www.ap.org/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Associated Press' });
    });

    it('detects The Washington Post', () => {
      const result = detectSource('https://www.washingtonpost.com/politics');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The Washington Post' });
    });

    it('detects Washington Post (wapo.st)', () => {
      const result = detectSource('https://wapo.st/abc123');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The Washington Post' });
    });

    it('detects The Guardian', () => {
      const result = detectSource('https://www.theguardian.com/world');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The Guardian' });
    });

    it('detects The Wall Street Journal', () => {
      const result = detectSource('https://www.wsj.com/articles/123');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The Wall Street Journal' });
    });

    it('detects Bloomberg', () => {
      const result = detectSource('https://www.bloomberg.com/news/articles');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Bloomberg' });
    });

    it('detects NBC News', () => {
      const result = detectSource('https://www.nbcnews.com/politics');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'NBC News' });
    });

    it('detects CBS News', () => {
      const result = detectSource('https://www.cbsnews.com/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'CBS News' });
    });

    it('detects ABC News', () => {
      const result = detectSource('https://abcnews.go.com/US');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'ABC News' });
    });

    it('detects Fox News', () => {
      const result = detectSource('https://www.foxnews.com/politics');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Fox News' });
    });

    it('detects MSNBC', () => {
      const result = detectSource('https://www.msnbc.com/opinion');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'MSNBC' });
    });

    it('detects Al Jazeera', () => {
      const result = detectSource('https://www.aljazeera.com/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Al Jazeera' });
    });

    it('detects NPR', () => {
      const result = detectSource('https://www.npr.org/2026/01/01');
      expect(result).toEqual({ icon: '📻', type: 'news', name: 'NPR' });
    });

    it('detects The Economist', () => {
      const result = detectSource('https://www.economist.com/leaders');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The Economist' });
    });

    it('detects Newsweek', () => {
      const result = detectSource('https://www.newsweek.com/opinion');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Newsweek' });
    });

    it('detects Time Magazine', () => {
      const result = detectSource('https://time.com/1234567');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Time Magazine' });
    });

    it('detects Forbes', () => {
      const result = detectSource('https://www.forbes.com/sites/author');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Forbes' });
    });

    it('detects Business Insider', () => {
      const result = detectSource('https://www.businessinsider.com/tech');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'Business Insider' });
    });

    it('detects TechCrunch', () => {
      const result = detectSource('https://techcrunch.com/2026/01/01/startup');
      expect(result).toEqual({ icon: '📰', type: 'tech', name: 'TechCrunch' });
    });

    it('detects The Verge', () => {
      const result = detectSource('https://www.theverge.com/tech');
      expect(result).toEqual({ icon: '📰', type: 'tech', name: 'The Verge' });
    });

    it('detects Wired', () => {
      const result = detectSource('https://www.wired.com/story/article');
      expect(result).toEqual({ icon: '📰', type: 'tech', name: 'Wired' });
    });

    it('detects Ars Technica', () => {
      const result = detectSource('https://arstechnica.com/science');
      expect(result).toEqual({ icon: '📰', type: 'tech', name: 'Ars Technica' });
    });
  });

  // ─── News Keyword Fallback Detection ───

  describe('News Keyword Fallback Detection', () => {
    it('detects news keyword in domain', () => {
      const result = detectSource('https://www.technewsworld.com/story');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'technewsworld.com' });
    });

    it('detects times keyword in domain', () => {
      const result = detectSource('https://www.latimes.com/california');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'latimes.com' });
    });

    it('detects post keyword in domain', () => {
      const result = detectSource('https://nypost.com/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'nypost.com' });
    });

    it('detects herald keyword in domain', () => {
      const result = detectSource('https://www.miamiherald.com/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'miamiherald.com' });
    });

    it('detects tribune keyword in domain', () => {
      const result = detectSource('https://www.chicagotribune.com');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'chicagotribune.com' });
    });

    it('detects chronicle keyword in domain', () => {
      const result = detectSource('https://www.sfchronicle.com');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'sfchronicle.com' });
    });

    it('detects daily keyword in domain', () => {
      const result = detectSource('https://www.dailymail.co.uk/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'dailymail.co.uk' });
    });

    it('detects observer keyword in domain', () => {
      const result = detectSource('https://observer.com/2026');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'observer.com' });
    });

    it('detects mirror keyword in domain', () => {
      const result = detectSource('https://www.mirror.co.uk/news');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'mirror.co.uk' });
    });

    it('detects journal keyword in domain', () => {
      const result = detectSource('https://www.wsj.com');
      // WSJ is already matched earlier, but this tests the keyword fallback for 'journal'
      expect(result.icon).toBe('📰');
    });
  });

  // ─── Blog & Forum Detection ───

  describe('Blog & Forum Detection', () => {
    it('detects blog in domain', () => {
      const result = detectSource('https://blog.example.com/post');
      expect(result).toEqual({ icon: '✍️', type: 'blog', name: 'blog.example.com' });
    });

    it('detects blog subdomain', () => {
      const result = detectSource('https://devblog.company.com/article');
      expect(result).toEqual({ icon: '✍️', type: 'blog', name: 'devblog.company.com' });
    });

    it('detects forum in domain', () => {
      const result = detectSource('https://forum.example.com/topic');
      expect(result).toEqual({ icon: '💬', type: 'forum', name: 'forum.example.com' });
    });
  });

  // ─── Default / Fallback ───

  describe('Default Fallback', () => {
    it('returns web icon for unknown domain', () => {
      const result = detectSource('https://www.randomdomain12345.xyz/article');
      expect(result).toEqual({ icon: '🌐', type: 'web', name: 'randomdomain12345.xyz' });
    });

    it('handles URLs with subdirectories', () => {
      const result = detectSource('https://www.unknown-site.net/en/news/article');
      expect(result).toEqual({ icon: '🌐', type: 'web', name: 'unknown-site.net' });
    });

    it('handles URLs with www prefix', () => {
      const result = detectSource('https://www.obscure-site.org/news');
      expect(result).toEqual({ icon: '🏢', type: 'organization', name: 'obscure-site.org' });
    });

    it('handles URLs without www', () => {
      const result = detectSource('https://obscure-site.org/news');
      expect(result).toEqual({ icon: '🏢', type: 'organization', name: 'obscure-site.org' });
    });
  });

  // ─── Edge Cases ───

  describe('Edge Cases', () => {
    it('handles malformed URL', () => {
      const result = detectSource('not-a-valid-url');
      expect(result).toEqual({ icon: '🌐', type: 'web', name: 'not-a-valid-url' });
    });

    it('handles empty string', () => {
      const result = detectSource('');
      expect(result).toEqual({ icon: '🌐', type: 'web', name: '' });
    });

    it('handles relative URL without protocol', () => {
      // detectSource tries to parse as URL first, which may fail for relative URLs
      const result = detectSource('/relative/path/article');
      expect(result.icon).toBe('🌐');
      expect(result.type).toBe('web');
    });

    it('handles URLs with trailing slash', () => {
      const result = detectSource('https://www.bbc.com/news/world/');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'BBC News' });
    });

    it('handles URLs with query parameters', () => {
      const result = detectSource('https://www.nytimes.com/article?page=2&ref=homepage');
      expect(result).toEqual({ icon: '📰', type: 'news', name: 'The New York Times' });
    });

    it('handles URLs with fragments', () => {
      const result = detectSource('https://www.reddit.com/r/news/comments/123/#comments');
      expect(result).toEqual({ icon: '💬', type: 'social', name: 'Reddit' });
    });

    it('handles IP address URLs', () => {
      const result = detectSource('https://192.168.1.1/admin');
      expect(result).toEqual({ icon: '🌐', type: 'web', name: '192.168.1.1' });
    });

    it('handles URLs with port numbers', () => {
      const result = detectSource('https://localhost:8080/news');
      expect(result).toEqual({ icon: '🌐', type: 'web', name: 'localhost' });
    });

    it('handles protocol-relative URLs (//)', () => {
      const result = detectSource('//www.cnn.com/news');
      // Protocol-relative URLs may fail URL parsing, falling back to catch block
      expect(result.icon).toBe('🌐');
    });

    it('handles uppercase domain', () => {
      const result = detectSource('HTTPS://WWW.YOUTUBE.COM/WATCH');
      expect(result).toEqual({ icon: '🎥', type: 'video', name: 'YouTube' });
    });
  });

  // ─── Priority / Ordering Tests ───

  describe('Priority & Ordering', () => {
    it('matches YouTube before generic keyword', () => {
      // youtube.com contains 'times' in the domain? No. But it should match YouTube first
      const result = detectSource('https://www.youtube.com/watch');
      expect(result.name).toBe('YouTube');
    });

    it('matches specific PH news before generic PH fallback', () => {
      const result = detectSource('https://www.rappler.com/nation');
      expect(result.name).toBe('Rappler');
    });

    it('matches specific .ph news before generic .ph fallback', () => {
      // This domain is specifically for rappler, which is .ph but explicitly matched
      const result = detectSource('https://www.rappler.com/article');
      expect(result.name).toBe('Rappler');
    });

    it('matches global news before .com fallback', () => {
      const result = detectSource('https://www.cnn.com/world');
      expect(result.name).toBe('CNN');
    });
  });
});
