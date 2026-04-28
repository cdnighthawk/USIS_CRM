from flask import Blueprint

purchase_orders_bp = Blueprint('purchase_orders', __name__, url_prefix='/api/purchase-orders')
