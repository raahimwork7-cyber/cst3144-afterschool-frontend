// Vue 3 app (loaded from the CDN in index.html)
const app = Vue.createApp({
  data() {
    return {
      siteName: 'After School Classes',

      // Update to your Render URL once deployed (e.g. 'https://your-service.onrender.com')
      apiUrl: 'https://m00999922-after-school.onrender.com',

      // Loaded dynamically from Express GET /lessons -> MongoDB Atlas
      lessons: [],
      isLoadingLessons: true,
      lessonLoadError: '',
      searchQuery: '',
      searchResults: [],
      isSearching: false,
      searchError: '',
      searchTimeout: null,
      searchRequestId: 0,

      // Sorting choices (bound to the two dropdowns with v-model)
      sortBy: 'topic',
      sortOrder: 'asc',

      // Cart: one entry per space added, storing the lesson's id (_id or id)
      cart: [],

      // Which page is showing
      showCart: false,

      // Checkout form
      name: '',
      phone: '',
      orderMessage: '',
      orderError: '',
      orderWasCreated: false,
      isSubmitting: false
    };
  },

  watch: {
    searchQuery(value) {
      const requestId = ++this.searchRequestId;
      clearTimeout(this.searchTimeout);
      this.searchError = '';

      const query = value.trim();
      if (!query) {
        this.searchResults = [];
        this.isSearching = false;
        return;
      }

      this.isSearching = true;
      this.searchTimeout = setTimeout(() => {
        this.searchLessons(query, requestId);
      }, 250);
    }
  },

  created() {
    this.fetchLessons();
  },

  beforeUnmount() {
    clearTimeout(this.searchTimeout);
  },

  computed: {
    sortedLessons() {
      const source = this.searchQuery.trim() ? this.searchResults : this.lessons;
      const list = [...source];
      const key = this.sortBy;

      list.sort((a, b) => {
        let result;
        if (key === 'price' || key === 'space') {
          result = Number(a[key]) - Number(b[key]);
        } else {
          result = String(a[key] ?? '').localeCompare(String(b[key] ?? ''));
        }
        return this.sortOrder === 'asc' ? result : -result;
      });

      return list;
    },

    cartItems() {
      const items = [];
      for (const id of this.cart) {
        const existing = items.find(item => item.lesson && item.lesson.id === id);
        if (existing) {
          existing.quantity++;
        } else {
          const foundLesson = this.lessons.find(l => l.id === id);
          if (foundLesson) {
            items.push({ lesson: foundLesson, quantity: 1 });
          }
        }
      }
      return items;
    },

    total() {
      return this.cartItems.reduce((sum, item) => sum + Number(item.lesson.price) * item.quantity, 0);
    },

    isNameValid() {
      return /^[A-Za-z]+(?: [A-Za-z]+)*$/.test(this.name.trim());
    },
    isPhoneValid() {
      return /^[0-9]+$/.test(this.phone);
    },
    canCheckout() {
      return this.isNameValid && this.isPhoneValid && this.cart.length > 0 &&
        !this.isSubmitting && !this.orderWasCreated;
    }
  },

  methods: {
    fetchLessons() {
      this.isLoadingLessons = true;
      this.lessonLoadError = '';

      return fetch(`${this.apiUrl}/lessons`)
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} while loading lessons`);
          }
          return response.json();
        })
        .then(data => {
          this.lessons = this.normalizeLessons(data);
        })
        .catch(error => {
          console.error('Failed to fetch lessons:', error);
          this.lessons = [];
          this.lessonLoadError = 'Could not load lessons from the server. Please try again.';
        })
        .finally(() => {
          this.isLoadingLessons = false;
        });
    },

    normalizeLessons(lessons) {
      if (!Array.isArray(lessons)) {
        throw new Error('Expected the lessons response to be an array');
      }
      return lessons.map((lesson, index) => ({
        ...lesson,
        // Prefer MongoDB _id so PUT /lessons/:id matches ObjectId(id)
        id: lesson._id ? String(lesson._id) : String(lesson.id ?? index + 1),
        price: Number(lesson.price),
        space: Number(lesson.space)
      }));
    },

    searchLessons(query, requestId) {
      this.isSearching = true;
      this.searchError = '';

      return fetch(`${this.apiUrl}/search?q=${encodeURIComponent(query)}`)
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} while searching lessons`);
          }
          return response.json();
        })
        .then(data => {
          if (requestId === this.searchRequestId) {
            this.searchResults = this.normalizeLessons(data).map(result =>
              this.lessons.find(lesson => lesson.id === result.id) || result
            );
          }
        })
        .catch(error => {
          if (requestId !== this.searchRequestId) {
            return;
          }
          console.error('Failed to search lessons:', error);
          this.searchResults = [];
          this.searchError = 'Could not search lessons from the server. Please try again.';
        })
        .finally(() => {
          if (requestId === this.searchRequestId) {
            this.isSearching = false;
          }
        });
    },

    canAddToCart(lesson) {
      return Number.isFinite(lesson.space) && lesson.space > 0;
    },

    addToCart(lesson) {
      if (!this.canAddToCart(lesson)) {
        return;
      }

      lesson.space--;
      this.cart.push(lesson.id);
    },

    removeFromCart(lesson) {
      const index = this.cart.indexOf(lesson.id);
      if (index !== -1) {
        this.cart.splice(index, 1);
        lesson.space++;
      }
      if (this.cart.length === 0) {
        this.showCart = false;
      }
    },

    toggleCart() {
      this.showCart = !this.showCart;
      this.orderMessage = '';
    },

    checkout() {
      if (!this.canCheckout) return;

      this.isSubmitting = true;
      this.orderMessage = '';
      this.orderError = '';
      const customerName = this.name.trim();
      const customerPhone = this.phone.trim();
      const spacesBookedTotal = this.cart.length;
      const lessonUpdates = this.cartItems.map(item => ({
        id: item.lesson.id,
        space: item.lesson.space
      }));

      const orderPayload = {
        name: customerName,
        phone: customerPhone,
        lessonIds: [...this.cart],
        space: spacesBookedTotal
      };

      return fetch(`${this.apiUrl}/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload)
      })
        .then(response => {
          if (!response.ok) {
            throw new Error(`HTTP ${response.status} while submitting order`);
          }
          this.orderWasCreated = true;
          return response.json();
        })
        .then(() => {
          const updateRequests = lessonUpdates.map(({ id, space }) =>
            fetch(`${this.apiUrl}/lessons/${id}`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ space })
            }).then(res => {
              if (!res.ok) {
                throw new Error(`HTTP ${res.status} while updating lesson ${id}`);
              }
              return res.json();
            })
          );
          return Promise.all(updateRequests);
        })
        .then(() => {
          this.orderMessage = `Thank you ${customerName}, your order has been submitted.`;
          this.orderWasCreated = false;
          this.cart = [];
          this.name = '';
          this.phone = '';
        })
        .catch(error => {
          console.error('Checkout error:', error);
          this.orderError = this.orderWasCreated
            ? 'Your order was submitted, but lesson spaces could not be updated. Please contact support before submitting another order.'
            : 'There was a problem submitting your order. Please try again.';
        })
        .finally(() => {
          this.isSubmitting = false;
        });
    },

    backToLessons() {
      this.showCart = false;
      this.orderMessage = '';
    }
  }
});

app.mount('#app');